#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    xdr::{
        ContractEventBody, Int128Parts, InvokeContractArgs, ScAddress, ScError, ScVal,
        SorobanAddressCredentials, SorobanAddressCredentialsWithDelegates,
        SorobanAuthorizationEntry, SorobanAuthorizedFunction, SorobanAuthorizedInvocation,
        SorobanCredentials, SorobanDelegateSignature, StringM, VecM,
    },
    InvokeError,
};

const PER_TX_CAP: i128 = 100;
const DAILY_CAP: i128 = 150;
const START_TIME: u64 = 10 * SECONDS_PER_DAY;
const MINT_AMOUNT: i128 = 1_000;
const EXPIRATION_LEDGER: u32 = 1_000;

// Stand-in for the agent: the host calls this contract's `__check_auth` when the
// wallet forwards authorization to it (a real agent is a G- or C-address).
#[contract]
pub struct ApprovingAgent;

#[contractimpl]
impl CustomAccountInterface for ApprovingAgent {
    type Signature = ();
    type Error = Error;

    fn __check_auth(
        _env: Env,
        _signature_payload: Hash<32>,
        _signature: (),
        _auth_contexts: Vec<Context>,
    ) -> Result<(), Error> {
        Ok(())
    }
}

struct Fixture<'a> {
    wallet: Address,
    wallet_client: PeculiumClient<'a>,
    agent: Address,
    token: Address,
    token_client: TokenClient<'a>,
    merchant: Address,
}

fn setup<'a>(env: &'a Env) -> Fixture<'a> {
    env.mock_all_auths();
    env.ledger().set_sequence_number(10);
    env.ledger().set_timestamp(START_TIME);

    let owner = Address::generate(env);
    let wallet = env.register(Peculium, (owner, PER_TX_CAP, DAILY_CAP));
    let wallet_client = PeculiumClient::new(env, &wallet);

    let agent = env.register(ApprovingAgent, ());
    wallet_client.set_agent(&agent);

    let merchant = Address::generate(env);
    let token = env
        .register_stellar_asset_contract_v2(Address::generate(env))
        .address();
    StellarAssetClient::new(env, &token).mint(&wallet, &MINT_AMOUNT);
    wallet_client.allow_merchant(&token, &merchant);

    Fixture {
        wallet,
        wallet_client,
        agent,
        token_client: TokenClient::new(env, &token),
        token,
        merchant,
    }
}

fn to_sc_address(address: &Address) -> ScAddress {
    address.clone().try_into().unwrap()
}

fn i128_val(amount: i128) -> ScVal {
    ScVal::I128(Int128Parts {
        hi: (amount >> 64) as i64,
        lo: amount as u64,
    })
}

// Builds the auth entry a wallet/tooling would attach: the wallet's credentials
// carrying delegated signers (CAP-71), with `contract.fn_name(args)` as root.
fn auth_entry(
    wallet: &Address,
    contract: &Address,
    fn_name: &str,
    args: std::vec::Vec<ScVal>,
    delegates: &[Address],
    nonce: i64,
) -> SorobanAuthorizationEntry {
    let delegates: std::vec::Vec<SorobanDelegateSignature> = delegates
        .iter()
        .map(|delegate| SorobanDelegateSignature {
            address: to_sc_address(delegate),
            signature: ScVal::Void,
            nested_delegates: VecM::default(),
        })
        .collect();
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::AddressWithDelegates(
            SorobanAddressCredentialsWithDelegates {
                address_credentials: SorobanAddressCredentials {
                    address: to_sc_address(wallet),
                    nonce,
                    signature_expiration_ledger: EXPIRATION_LEDGER,
                    signature: ScVal::Void,
                },
                delegates: delegates.try_into().unwrap(),
            },
        ),
        root_invocation: SorobanAuthorizedInvocation {
            function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                contract_address: to_sc_address(contract),
                function_name: StringM::try_from(fn_name).unwrap().into(),
                args: args.try_into().unwrap(),
            }),
            sub_invocations: VecM::default(),
        },
    }
}

fn transfer_auth(
    f: &Fixture,
    token: &Address,
    to: &Address,
    amount: i128,
    delegates: &[Address],
    nonce: i64,
) -> SorobanAuthorizationEntry {
    auth_entry(
        &f.wallet,
        token,
        "transfer",
        std::vec![
            ScVal::Address(to_sc_address(&f.wallet)),
            ScVal::Address(to_sc_address(to)),
            i128_val(amount),
        ],
        delegates,
        nonce,
    )
}

// Installs a fresh auth entry and executes the transfer; panics if it fails.
fn transfer_as_agent(env: &Env, f: &Fixture, nonce: i64, to: &Address, amount: i128) {
    env.set_auths(&[transfer_auth(
        f,
        &f.token,
        to,
        amount,
        &[f.agent.clone()],
        nonce,
    )]);
    f.token_client.transfer(&f.wallet, to, &amount);
}

// The host intentionally masks every `__check_auth` failure as an opaque auth
// error at the call boundary, so the wallet's typed error code only survives in
// the diagnostic event logged when the contract error leaves the wallet frame.
fn contract_error_code(env: &Env) -> u32 {
    let events = env.host().get_diagnostic_events().unwrap();
    for host_event in events.0.iter() {
        let ContractEventBody::V0(body) = &host_event.event.body;
        for topic in body.topics.iter() {
            if let ScVal::Error(ScError::Contract(code)) = topic {
                return *code;
            }
        }
    }
    panic!("no contract error found in diagnostic events");
}

fn assert_rejected<T, C>(
    env: &Env,
    result: Result<Result<T, C>, Result<soroban_sdk::Error, InvokeError>>,
    expected: Error,
) {
    assert!(result.is_err(), "call unexpectedly succeeded");
    assert_eq!(contract_error_code(env), expected as u32);
}

#[test]
fn allows_transfer_within_caps_to_allowlisted_merchant() {
    let env = Env::default();
    let f = setup(&env);

    transfer_as_agent(&env, &f, 1, &f.merchant, PER_TX_CAP);
    transfer_as_agent(&env, &f, 2, &f.merchant, DAILY_CAP - PER_TX_CAP);

    assert_eq!(f.token_client.balance(&f.wallet), MINT_AMOUNT - DAILY_CAP);
    assert_eq!(f.token_client.balance(&f.merchant), DAILY_CAP);
    assert_eq!(
        f.wallet_client.daily_spend(),
        SpendRecord {
            day: START_TIME / SECONDS_PER_DAY,
            spent: DAILY_CAP,
        }
    );
}

#[test]
fn rejects_amount_above_per_tx_cap() {
    let env = Env::default();
    let f = setup(&env);
    let amount = PER_TX_CAP + 1;

    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &f.merchant,
        amount,
        &[f.agent.clone()],
        1,
    )]);
    let result = f.token_client.try_transfer(&f.wallet, &f.merchant, &amount);

    assert_rejected(&env, result, Error::ExceedsPerTxCap);
    assert_eq!(f.token_client.balance(&f.merchant), 0);
    assert_eq!(f.wallet_client.daily_spend().spent, 0);
}

#[test]
fn rejects_cumulative_spend_above_daily_cap() {
    let env = Env::default();
    let f = setup(&env);
    transfer_as_agent(&env, &f, 1, &f.merchant, PER_TX_CAP);

    // Within the per-tx cap, but 151 in total would exceed the 150 daily cap.
    let amount = DAILY_CAP - PER_TX_CAP + 1;
    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &f.merchant,
        amount,
        &[f.agent.clone()],
        2,
    )]);
    let result = f.token_client.try_transfer(&f.wallet, &f.merchant, &amount);

    assert_rejected(&env, result, Error::ExceedsDailyCap);
    assert_eq!(f.token_client.balance(&f.merchant), PER_TX_CAP);
    assert_eq!(f.wallet_client.daily_spend().spent, PER_TX_CAP);
}

#[test]
fn daily_spend_resets_after_advancing_one_day() {
    let env = Env::default();
    let f = setup(&env);
    let first_day = START_TIME / SECONDS_PER_DAY;
    transfer_as_agent(&env, &f, 1, &f.merchant, PER_TX_CAP);

    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &f.merchant,
        PER_TX_CAP,
        &[f.agent.clone()],
        2,
    )]);
    let same_day = f
        .token_client
        .try_transfer(&f.wallet, &f.merchant, &PER_TX_CAP);
    assert_rejected(&env, same_day, Error::ExceedsDailyCap);

    env.ledger().set_timestamp(START_TIME + SECONDS_PER_DAY);
    transfer_as_agent(&env, &f, 3, &f.merchant, PER_TX_CAP);

    assert_eq!(f.token_client.balance(&f.merchant), 2 * PER_TX_CAP);
    assert_eq!(
        f.wallet_client.daily_spend(),
        SpendRecord {
            day: first_day + 1,
            spent: PER_TX_CAP,
        }
    );
}

#[test]
fn rejects_unallowlisted_merchant() {
    let env = Env::default();
    let f = setup(&env);
    let stranger = Address::generate(&env);
    let amount = 10;

    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &stranger,
        amount,
        &[f.agent.clone()],
        1,
    )]);
    let result = f.token_client.try_transfer(&f.wallet, &stranger, &amount);

    assert_rejected(&env, result, Error::MerchantNotAllowed);
    assert_eq!(f.token_client.balance(&stranger), 0);
}

#[test]
fn rejects_approve_call() {
    let env = Env::default();
    let f = setup(&env);
    let spender = Address::generate(&env);
    let amount = 10_i128;
    let live_until_ledger = EXPIRATION_LEDGER;

    let entry = auth_entry(
        &f.wallet,
        &f.token,
        "approve",
        std::vec![
            ScVal::Address(to_sc_address(&f.wallet)),
            ScVal::Address(to_sc_address(&spender)),
            i128_val(amount),
            ScVal::U32(live_until_ledger),
        ],
        &[f.agent.clone()],
        1,
    );
    env.set_auths(&[entry]);
    let result = f
        .token_client
        .try_approve(&f.wallet, &spender, &amount, &live_until_ledger);

    assert_rejected(&env, result, Error::FunctionNotAllowed);
    assert_eq!(f.token_client.allowance(&f.wallet, &spender), 0);
}

#[test]
fn rejects_unallowlisted_token() {
    let env = Env::default();
    let f = setup(&env);
    let other_token = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    StellarAssetClient::new(&env, &other_token).mint(&f.wallet, &MINT_AMOUNT);
    let other_client = TokenClient::new(&env, &other_token);
    let amount = 10;

    env.set_auths(&[transfer_auth(
        &f,
        &other_token,
        &f.merchant,
        amount,
        &[f.agent.clone()],
        1,
    )]);
    let result = other_client.try_transfer(&f.wallet, &f.merchant, &amount);

    assert_rejected(&env, result, Error::TokenNotAllowed);
    assert_eq!(other_client.balance(&f.merchant), 0);
}

#[test]
fn rejects_transfer_after_owner_revokes_agent() {
    let env = Env::default();
    let f = setup(&env);
    assert_eq!(f.wallet_client.agent(), Some(f.agent.clone()));

    f.wallet_client.revoke_agent();
    assert_eq!(f.wallet_client.agent(), None);

    let amount = 10;
    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &f.merchant,
        amount,
        &[f.agent.clone()],
        1,
    )]);
    let result = f.token_client.try_transfer(&f.wallet, &f.merchant, &amount);

    assert_rejected(&env, result, Error::AgentRevoked);
    assert_eq!(f.token_client.balance(&f.merchant), 0);
}

#[test]
fn rejects_self_and_mutual_delegation_loops() {
    let env = Env::default();
    env.mock_all_auths();
    let owner = Address::generate(&env);
    let wallet_a = env.register(Peculium, (owner.clone(), PER_TX_CAP, DAILY_CAP));
    let client_a = PeculiumClient::new(&env, &wallet_a);
    let wallet_b = env.register(Peculium, (owner, PER_TX_CAP, DAILY_CAP));
    let client_b = PeculiumClient::new(&env, &wallet_b);

    // Self-delegation: a wallet cannot be its own agent.
    assert_eq!(
        client_a.try_set_agent(&wallet_a),
        Err(Ok(Error::DelegationLoop))
    );

    // A -> B is fine until B points back at A.
    client_a.set_agent(&wallet_b);
    assert_eq!(client_a.agent(), Some(wallet_b.clone()));
    assert_eq!(
        client_b.try_set_agent(&wallet_a),
        Err(Ok(Error::DelegationLoop))
    );
    assert_eq!(client_b.agent(), None);
}

#[test]
fn rejects_missing_or_foreign_delegated_signer() {
    let env = Env::default();
    let f = setup(&env);
    let amount = 10;

    // No delegated signers attached at all.
    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &f.merchant,
        amount,
        &[],
        1,
    )]);
    let no_delegate = f.token_client.try_transfer(&f.wallet, &f.merchant, &amount);
    assert_rejected(&env, no_delegate, Error::Unauthorized);

    // A different approving address than the registered agent.
    let foreign_agent = env.register(ApprovingAgent, ());
    env.set_auths(&[transfer_auth(
        &f,
        &f.token,
        &f.merchant,
        amount,
        &[foreign_agent],
        2,
    )]);
    let foreign = f.token_client.try_transfer(&f.wallet, &f.merchant, &amount);
    assert_rejected(&env, foreign, Error::Unauthorized);
}

#[test]
fn accepts_account_address_as_agent() {
    let env = Env::default();
    env.mock_all_auths();
    let owner = Address::generate(&env);
    let wallet = env.register(Peculium, (owner, PER_TX_CAP, DAILY_CAP));
    let client = PeculiumClient::new(&env, &wallet);
    let account_agent = Address::generate(&env);

    // Plain accounts are valid agents: the loop walk ends at a non-contract.
    client.set_agent(&account_agent);
    assert_eq!(client.agent(), Some(account_agent));
}

#[test]
fn rejects_invalid_policy_caps() {
    let env = Env::default();
    let f = setup(&env);
    let client = &f.wallet_client;

    assert_eq!(
        client.try_set_caps(&0, &DAILY_CAP),
        Err(Ok(Error::InvalidPolicy))
    );
    assert_eq!(
        client.try_set_caps(&-1, &DAILY_CAP),
        Err(Ok(Error::InvalidPolicy))
    );
    assert_eq!(
        client.try_set_caps(&PER_TX_CAP, &0),
        Err(Ok(Error::InvalidPolicy))
    );
    assert_eq!(
        client.try_set_caps(&DAILY_CAP, &PER_TX_CAP),
        Err(Ok(Error::InvalidPolicy))
    );

    client.set_caps(&50, &200);
    assert_eq!(client.per_tx_cap(), 50);
    assert_eq!(client.daily_cap(), 200);
}
