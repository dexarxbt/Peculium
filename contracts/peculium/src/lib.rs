#![no_std]

use soroban_sdk::{
    auth::{Context, ContractContext, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    panic_with_error, symbol_short, Address, Env, Executable, TryFromVal, Vec,
};

const SECONDS_PER_DAY: u64 = 86_400;
const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const TTL_EXTEND_TO: u32 = 120 * DAY_IN_LEDGERS;
// Delegation chains are walked across contracts; the bound keeps `set_agent`
// cost independent of whatever graph the owner points at and fails closed.
const MAX_DELEGATION_DEPTH: u32 = 8;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Unauthorized = 1,
    AgentRevoked = 2,
    ExceedsPerTxCap = 3,
    ExceedsDailyCap = 4,
    TokenNotAllowed = 5,
    MerchantNotAllowed = 6,
    FunctionNotAllowed = 7,
    DelegationLoop = 8,
    InvalidPolicy = 9,
}

// Single key enum for the whole contract: keys are stored by variant name, so a
// second enum sharing a variant name would silently collide.
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Owner,
    Agent,
    PerTxCap,
    DailyCap,
    DailySpend,
    // Presence marks a token as known; the value counts its allowlisted pairs.
    Token(Address),
    // Presence of a pair is the allowlist entry itself.
    Merchant(Address, Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendRecord {
    pub day: u64,
    pub spent: i128,
}

#[contract]
pub struct Peculium;

#[contractimpl]
impl Peculium {
    pub fn __constructor(env: Env, owner: Address, per_tx_cap: i128, daily_cap: i128) {
        if let Err(err) = Self::validate_caps(per_tx_cap, daily_cap) {
            panic_with_error!(&env, err);
        }
        let daily_spend = SpendRecord {
            day: Self::current_day(&env),
            spent: 0,
        };
        let storage = env.storage().instance();
        storage.set(&DataKey::Owner, &owner);
        storage.set(&DataKey::PerTxCap, &per_tx_cap);
        storage.set(&DataKey::DailyCap, &daily_cap);
        storage.set(&DataKey::DailySpend, &daily_spend);
        Self::extend_instance_ttl(&env);
    }

    pub fn set_agent(env: Env, agent: Address) -> Result<(), Error> {
        Self::load_owner(&env).require_auth();

        let this = env.current_contract_address();
        // This wallet delegating to itself would make `delegate_auth` re-enter
        // its own `__check_auth` forever.
        if agent == this {
            return Err(Error::DelegationLoop);
        }

        let mut cursor = agent.clone();
        for _ in 0..MAX_DELEGATION_DEPTH {
            match Self::fetch_agent(&env, &cursor) {
                // wallet -> agent -> ... -> wallet would be a delegation cycle.
                Some(next) if next == this => return Err(Error::DelegationLoop),
                Some(next) => cursor = next,
                None => {
                    env.storage().instance().set(&DataKey::Agent, &agent);
                    Self::extend_instance_ttl(&env);
                    return Ok(());
                }
            }
        }
        // A chain longer than the bound cannot be proven acyclic, so refuse it.
        Err(Error::DelegationLoop)
    }

    pub fn revoke_agent(env: Env) {
        Self::load_owner(&env).require_auth();
        env.storage().instance().remove(&DataKey::Agent);
    }

    pub fn set_caps(env: Env, per_tx_cap: i128, daily_cap: i128) -> Result<(), Error> {
        Self::load_owner(&env).require_auth();
        Self::validate_caps(per_tx_cap, daily_cap)?;
        let storage = env.storage().instance();
        storage.set(&DataKey::PerTxCap, &per_tx_cap);
        storage.set(&DataKey::DailyCap, &daily_cap);
        Self::extend_instance_ttl(&env);
        Ok(())
    }

    pub fn allow_merchant(env: Env, token: Address, merchant: Address) {
        Self::load_owner(&env).require_auth();
        let merchant_key = DataKey::Merchant(token.clone(), merchant);
        if env.storage().persistent().has(&merchant_key) {
            return;
        }
        let token_key = DataKey::Token(token);
        let count: u32 = env.storage().persistent().get(&token_key).unwrap_or(0);
        let persistent = env.storage().persistent();
        persistent.set(&token_key, &(count + 1));
        persistent.extend_ttl(&token_key, TTL_THRESHOLD, TTL_EXTEND_TO);
        persistent.set(&merchant_key, &());
        persistent.extend_ttl(&merchant_key, TTL_THRESHOLD, TTL_EXTEND_TO);
        Self::extend_instance_ttl(&env);
    }

    pub fn revoke_merchant(env: Env, token: Address, merchant: Address) {
        Self::load_owner(&env).require_auth();
        let merchant_key = DataKey::Merchant(token.clone(), merchant);
        if !env.storage().persistent().has(&merchant_key) {
            return;
        }
        let token_key = DataKey::Token(token);
        let persistent = env.storage().persistent();
        persistent.remove(&merchant_key);
        let count: u32 = persistent.get(&token_key).unwrap_or(0);
        if count <= 1 {
            // Last pair gone: the token is no longer known, so transfers through
            // it report TokenNotAllowed again instead of MerchantNotAllowed.
            persistent.remove(&token_key);
        } else {
            persistent.set(&token_key, &(count - 1));
        }
        Self::extend_instance_ttl(&env);
    }

    pub fn agent(env: Env) -> Option<Address> {
        env.storage().instance().get(&DataKey::Agent)
    }

    pub fn per_tx_cap(env: Env) -> i128 {
        env.storage()
            .instance()
            .get(&DataKey::PerTxCap)
            .unwrap_or(0)
    }

    pub fn daily_cap(env: Env) -> i128 {
        env.storage()
            .instance()
            .get(&DataKey::DailyCap)
            .unwrap_or(0)
    }

    pub fn daily_spend(env: Env) -> SpendRecord {
        env.storage()
            .instance()
            .get(&DataKey::DailySpend)
            .unwrap_or(SpendRecord {
                day: Self::current_day(&env),
                spent: 0,
            })
    }

    fn load_owner(env: &Env) -> Address {
        match env.storage().instance().get(&DataKey::Owner) {
            Some(owner) => owner,
            None => panic_with_error!(env, Error::Unauthorized),
        }
    }

    fn validate_caps(per_tx_cap: i128, daily_cap: i128) -> Result<(), Error> {
        // Non-positive caps are meaningless, and a per-tx cap above the daily
        // cap makes the policy self-contradictory.
        if per_tx_cap <= 0 || daily_cap <= 0 || per_tx_cap > daily_cap {
            return Err(Error::InvalidPolicy);
        }
        Ok(())
    }

    fn current_day(env: &Env) -> u64 {
        env.ledger().timestamp() / SECONDS_PER_DAY
    }

    fn extend_instance_ttl(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    // Reads the agent of another wallet without trusting it: any failure (missing
    // function, wrong return type) just ends the chain walk.
    fn fetch_agent(env: &Env, wallet: &Address) -> Option<Address> {
        // `try_call` only recovers errors raised inside the callee. Probing a
        // plain account (or non-existent address) fails in the host function
        // itself, and a failed host call traps the calling WASM on-chain — so
        // only contract addresses are probed at all.
        if !matches!(
            wallet.executable(),
            Some(Executable::Wasm(_)) | Some(Executable::StellarAsset)
        ) {
            return None;
        }
        env.try_invoke_contract::<Option<Address>, soroban_sdk::Error>(
            wallet,
            &symbol_short!("agent"),
            Vec::new(env),
        )
        .ok()
        .and_then(|result| result.ok())
        .flatten()
    }
}

#[contractimpl]
impl CustomAccountInterface for Peculium {
    // The wallet owns no key: every authorization is forwarded to the agent
    // registered by the owner via CAP-71 delegated signers.
    type Signature = ();
    type Error = Error;

    fn __check_auth(
        env: Env,
        _signature_payload: Hash<32>,
        _signature: (),
        auth_contexts: Vec<Context>,
    ) -> Result<(), Error> {
        let agent: Address = env
            .storage()
            .instance()
            .get(&DataKey::Agent)
            .ok_or(Error::AgentRevoked)?;

        // Delegated signers are transaction-supplied and unsanitized; the only
        // acceptable delegate is the stored agent, presented alone.
        let delegates = env.custom_account().get_delegated_signers();
        if delegates.len() != 1 || delegates.get(0) != Some(agent.clone()) {
            return Err(Error::Unauthorized);
        }

        let wallet = env.current_contract_address();
        let per_tx_cap: i128 = env
            .storage()
            .instance()
            .get(&DataKey::PerTxCap)
            .ok_or(Error::InvalidPolicy)?;
        let daily_cap: i128 = env
            .storage()
            .instance()
            .get(&DataKey::DailyCap)
            .ok_or(Error::InvalidPolicy)?;

        // Spend day comes only from the ledger clock; the counter resets when
        // the ledger crosses into a new 86,400-second window.
        let day = Self::current_day(&env);
        let record: SpendRecord = env
            .storage()
            .instance()
            .get(&DataKey::DailySpend)
            .unwrap_or(SpendRecord { day, spent: 0 });
        let spent_today = if record.day == day { record.spent } else { 0 };

        let mut tx_total: i128 = 0;
        for context in auth_contexts.iter() {
            let Context::Contract(ContractContext {
                contract,
                fn_name,
                args,
            }) = context
            else {
                return Err(Error::FunctionNotAllowed);
            };
            // A transfer the policy can bound needs exactly the three SEP-41
            // arguments; any other function (approve, transfer_from, ...) or
            // malformed argument list is outside the allowlist.
            if fn_name != symbol_short!("transfer") || args.len() != 3 {
                return Err(Error::FunctionNotAllowed);
            }
            let (Some(from_val), Some(to_val), Some(amount_val)) =
                (args.get(0), args.get(1), args.get(2))
            else {
                return Err(Error::FunctionNotAllowed);
            };

            let from = Address::try_from_val(&env, &from_val).map_err(|_| Error::Unauthorized)?;
            if from != wallet {
                return Err(Error::Unauthorized);
            }
            // Muxed destinations do not decode as a plain Address and therefore
            // can never match an allowlisted recipient.
            let merchant =
                Address::try_from_val(&env, &to_val).map_err(|_| Error::MerchantNotAllowed)?;
            let amount =
                i128::try_from_val(&env, &amount_val).map_err(|_| Error::FunctionNotAllowed)?;
            // A negative amount is not a payment: bounding it by a cap would let
            // it slip through as "small".
            if amount < 0 {
                return Err(Error::FunctionNotAllowed);
            }

            if !env
                .storage()
                .persistent()
                .has(&DataKey::Token(contract.clone()))
            {
                return Err(Error::TokenNotAllowed);
            }
            if !env
                .storage()
                .persistent()
                .has(&DataKey::Merchant(contract.clone(), merchant))
            {
                return Err(Error::MerchantNotAllowed);
            }

            tx_total = tx_total.checked_add(amount).ok_or(Error::ExceedsPerTxCap)?;
            if tx_total > per_tx_cap {
                return Err(Error::ExceedsPerTxCap);
            }
        }

        let new_spent = spent_today
            .checked_add(tx_total)
            .ok_or(Error::ExceedsDailyCap)?;
        if new_spent > daily_cap {
            return Err(Error::ExceedsDailyCap);
        }

        // Commit before forwarding auth so a re-entrant agent cannot observe a
        // stale daily counter; any failure in `delegate_auth` reverts this write.
        env.storage().instance().set(
            &DataKey::DailySpend,
            &SpendRecord {
                day,
                spent: new_spent,
            },
        );
        Self::extend_instance_ttl(&env);

        // Host checks that the agent (account or contract) actually authorized
        // this invocation and fails the whole call otherwise.
        env.custom_account().delegate_auth(&agent);
        Ok(())
    }
}

mod test;
