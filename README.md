<div align="center">

<a href="https://peculiumos.vercel.app/"><img src="apps/web/app/icon.svg" alt="Peculium" width="68" height="68" /></a>

<h1>Peculium</h1>

**Account-layer spending policy for autonomous AI agents on Stellar.**

Delegated CAP-71 signers move funds inside strict on-chain bounds enforced by Soroban `__check_auth`.<br />
No off-chain relayers, no custodial middleware, no unbounded keys.

[![Live Dashboard](https://img.shields.io/badge/Live_Dashboard-peculiumos.vercel.app-0E0F0E?style=flat-square)](https://peculiumos.vercel.app/)
[![Soroban Contract](https://img.shields.io/badge/Soroban_Contract-Testnet-0A5C46?style=flat-square)](https://stellar.expert/explorer/testnet/contract/CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV)
![Tests](https://img.shields.io/badge/Tests-12_Passing-111110?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-55524C?style=flat-square)

[Live Dashboard](https://peculiumos.vercel.app/) · [Security Model](https://peculiumos.vercel.app/security) · [Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV) · [Proof Runner](#proof-runner)

</div>

<a href="https://peculiumos.vercel.app/"><img src="apps/web/public/og-image.png" alt="Peculium - Bounded AI wallets enforced at the account layer" width="100%" /></a>

## Why Peculium exists

Autonomous agents need spending authority, but a raw private key gives them the entire treasury. A prompt injection, a runaway loop, or a hallucinated recipient turns signing power into an unbounded loss, and off-chain guardrails fail open when the model or the relayer is compromised.

Peculium moves the spending policy into the account itself. The owner registers a revocable CAP-71 `AddressWithDelegates` agent signer, and Soroban invokes `__check_auth` on every authorization to enforce the function, token, merchant, per-transaction cap, and daily cap before funds move.

![Peculium authorization architecture from agent signer through __check_auth gates to approved and rejected branches](docs/architecture.svg)

![Unbounded key compared with Peculium across prompt injection, infinite loop, and rogue merchant](docs/comparison.svg)

## Live proof

![Per-transaction cap ceiling and daily spend budget with approved and rejected transfers](docs/policy-bounds.svg)

**Contract** `CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV` · **Policy** `per_tx_cap` 5 PUSD (`50000000`) and `daily_cap` 100 PUSD (`1000000000`) · **WASM** `807b1685432f40c416bf2d6bf5f189d5ffda808f8c7b57c4120aadce24a101a5` (`9,902 bytes`)

| Proof | Transaction or result | State |
|---|---|---|
| Valid `2 PUSD` transfer to `merchant_ok` (Run 1) | [`38c0e891d2922e86a85bb2cb545ec98d4a2f2c7b4259c03e929038a2c809b753`](https://stellar.expert/explorer/testnet/tx/38c0e891d2922e86a85bb2cb545ec98d4a2f2c7b4259c03e929038a2c809b753) | Submitted, `SUCCESS` |
| Valid `2 PUSD` transfer to `merchant_ok` (Run 2) | [`8b09dbcf64e4c5a4bfa094706f8cee74bde10f49dcc01881c159ea9674e52584`](https://stellar.expert/explorer/testnet/tx/8b09dbcf64e4c5a4bfa094706f8cee74bde10f49dcc01881c159ea9674e52584) | Submitted, `SUCCESS` |
| Overspend `6 PUSD` (`> 5 PUSD` cap) | `ExceedsPerTxCap (#3)` | Enforce Simulation |
| Rogue recipient `1 PUSD` to `merchant_bad` | `MerchantNotAllowed (#6)` | Enforce Simulation |
| Approval bypass `approve(merchant_bad, 1 PUSD)` | `FunctionNotAllowed (#7)` | Enforce Simulation |

Blocked attempts run through RPC `simulateTransaction` with `authMode: "enforce"` and are never signed, submitted, or written to state. Because the Soroban host masks custom-account `__check_auth` errors as `Error(Auth, InvalidAction)` at the call boundary, the proof runner decodes the exact typed contract error code from the simulation diagnostic events (for example `{"type":"contract","code":3}`).

<details>
<summary>Deployment identities and setup transactions</summary>

**Identities**

| Role | Value |
|---|---|
| `token_sac` | `CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B` |
| `owner` (also PUSD issuer and admin) | `GDX7QTRWM4FQV3ETJJCUUTET6XM2W5KI26JGIH5E3NNH6GXCUSY2X7IO` |
| `agent` | `GABEO375TNHBEPR42J33MCCNHYKRHDTK4SOAB3G2F6QLYDNJEL2EEJQK` |
| `merchant_ok` | `GAWCCY5OZUA6DGLKL7VWY5YQ4DFFJBBMHXN2SXY5IDPLVQYCKNFADH3F` |
| `merchant_bad` | `GDERKBSWGLA3X4LEF4RK5OIMH2ZQCFVFVN25PXPOHXGCTLAS63Z3JS6N` |

Asset `PUSD:GDX7QTRWM4FQV3ETJJCUUTET6XM2W5KI26JGIH5E3NNH6GXCUSY2X7IO` is a throwaway test token with 7 decimals, not real USDC. The wallet contract holds 1,000,000 PUSD minted during setup.

**Setup transactions**

| Step | Transaction |
|---|---|
| Deploy PUSD Stellar Asset Contract (`stellar contract asset deploy`) | [`a1697a997b553f32d021a776e5711bb8092ce2e36db1349bf0f496be6cf3aff3`](https://stellar.expert/explorer/testnet/tx/a1697a997b553f32d021a776e5711bb8092ce2e36db1349bf0f496be6cf3aff3) |
| Upload Peculium WASM | [`10fe9965f1478bc2910f899d83d1522985526c76710b19735b41df2527a2360c`](https://stellar.expert/explorer/testnet/tx/10fe9965f1478bc2910f899d83d1522985526c76710b19735b41df2527a2360c) |
| Deploy & construct Peculium (`owner`, `50000000`, `1000000000`) | [`96bec612063c91f919817947cd1f49ffc3418f2bb389eed66b2ffb6a9dad4e77`](https://stellar.expert/explorer/testnet/tx/96bec612063c91f919817947cd1f49ffc3418f2bb389eed66b2ffb6a9dad4e77) |
| `set_agent(agent)` | [`a71515e7661bdb8ea6a88a9fc858ad7ca0daa4fffa0fdd58a2fddf4437532868`](https://stellar.expert/explorer/testnet/tx/a71515e7661bdb8ea6a88a9fc858ad7ca0daa4fffa0fdd58a2fddf4437532868) |
| `allow_merchant(PUSD SAC, merchant_ok)` | [`12f463886ac840d930fc0bfecd118600218310c7144e1fb272c252b0079a35a8`](https://stellar.expert/explorer/testnet/tx/12f463886ac840d930fc0bfecd118600218310c7144e1fb272c252b0079a35a8) |
| Mint 1,000,000 PUSD to the wallet contract | [`694e1d71533cd4ca29c632893416d5845709fc7369f1b94449b59d1ca992449b`](https://stellar.expert/explorer/testnet/tx/694e1d71533cd4ca29c632893416d5845709fc7369f1b94449b59d1ca992449b) |
| `merchant_ok` trustline for PUSD | [`11537a84a34caa05c9e01842963d2b31e4315f198099513a9e8d12a0481c24be`](https://stellar.expert/explorer/testnet/tx/11537a84a34caa05c9e01842963d2b31e4315f198099513a9e8d12a0481c24be) |
| `merchant_bad` trustline for PUSD | [`dd888eb1ea0021189be2b9d5b7958ca9c7688e5b916e5fd95529b15274bf814d`](https://stellar.expert/explorer/testnet/tx/dd888eb1ea0021189be2b9d5b7958ca9c7688e5b916e5fd95529b15274bf814d) |

</details>

## Contract API

```rust
#[contractimpl]
impl Peculium {
    // one-time deployment
    pub fn __constructor(env: Env, owner: Address, per_tx_cap: i128, daily_cap: i128);

    // owner-only policy management
    pub fn set_agent(env: Env, agent: Address);
    pub fn revoke_agent(env: Env);
    pub fn set_caps(env: Env, per_tx_cap: i128, daily_cap: i128);
    pub fn allow_merchant(env: Env, token: Address, merchant: Address);
    pub fn revoke_merchant(env: Env, token: Address, merchant: Address);

    // read-only views
    pub fn agent(env: Env) -> Option<Address>;
    pub fn per_tx_cap(env: Env) -> i128;
    pub fn daily_cap(env: Env) -> i128;
    pub fn daily_spend(env: Env) -> (u64, i128); // (ledger day, spent)

    // CustomAccountInterface
    fn __check_auth(
        env: Env,
        payload: Bytes,
        signature: Val,
        contexts: Vec<Context>,
    ) -> Result<(), Error>;
}
```

## Repository structure

```text
.
├── contracts/peculium/src/   # lib.rs contract (#![no_std]) and test.rs host unit tests
├── scripts/demo.ts           # Stellar Testnet proof runner (npm run demo)
├── examples/agent-tool.ts    # standalone LLM tool-calling payment example
├── apps/web/                 # read-only Next.js 16 App Router dashboard
├── deployments/testnet.json  # non-secret deployment metadata
├── docs/                     # architecture.svg, comparison.svg, policy-bounds.svg
├── AGENTS.md
└── README.md
```

## Quickstart

### 1. Build and test contract

Requirements: Rust stable with the `wasm32v1-none` target (`rustup target add wasm32v1-none`) and `stellar-cli` 30.1.0.

```sh
cargo test                 # 12 host unit tests, zero warnings
stellar contract build     # target/wasm32v1-none/release/peculium.wasm
```

`test.rs` exercises the real Stellar Asset Contract authorization path with explicit delegated signers, covering `require_auth`, `__check_auth`, `delegate_auth`, caps, allowlists, daily reset, revocation, and delegation loops.

### 2. Run dashboard locally

Requires Node.js 22.18+.

```sh
cd apps/web
npm install
npm run build
npm run start              # http://localhost:3000
```

Set `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS origin for links, metadata, sitemap, and robots output, and set `NEXT_PUBLIC_GSC_VERIFICATION` to emit the Google Search Console verification tag. The dashboard is self-contained for hosting with Root Directory set to `apps/web`; `npm run build` refreshes its bundled `data/testnet.json` from `deployments/testnet.json` when the full repository is present.

<a id="proof-runner"></a>

### 3. Proof runner

Requires Node.js 22.18+ and `@stellar/stellar-sdk` 17.5.0. These commands deploy a fresh instance and run the proof runner against it:

```sh
stellar keys generate owner --network testnet --fund
stellar keys generate agent --network testnet --fund
stellar keys generate merchant_ok --network testnet --fund
stellar keys generate merchant_bad --network testnet --fund

OWNER_PUB=$(stellar keys address owner)
AGENT_PUB=$(stellar keys address agent)
MERCHANT_OK_PUB=$(stellar keys address merchant_ok)
MERCHANT_BAD_PUB=$(stellar keys address merchant_bad)
ASSET="PUSD:${OWNER_PUB}"

stellar contract build

stellar contract asset deploy --asset "$ASSET" --source-account owner --network testnet --alias pusd
TOKEN_ID=$(stellar contract id asset --asset "$ASSET" --network testnet)

stellar contract deploy \
  --wasm target/wasm32v1-none/release/peculium.wasm \
  --source-account owner \
  --network testnet \
  --alias peculium \
  -- --owner "$OWNER_PUB" --per_tx_cap 50000000 --daily_cap 1000000000
CONTRACT_ID=$(stellar contract alias show peculium)

stellar contract invoke --id "$CONTRACT_ID" --source-account owner --network testnet -- set_agent --agent "$AGENT_PUB"
stellar contract invoke --id "$CONTRACT_ID" --source-account owner --network testnet -- allow_merchant --token "$TOKEN_ID" --merchant "$MERCHANT_OK_PUB"
stellar contract invoke --id "$TOKEN_ID" --source-account owner --network testnet -- mint --to "$CONTRACT_ID" --amount 10000000000000
stellar tx new change-trust --source-account merchant_ok --line "$ASSET" --network testnet
stellar tx new change-trust --source-account merchant_bad --line "$ASSET" --network testnet

export CONTRACT_ID TOKEN_ID
export MERCHANT_OK="$MERCHANT_OK_PUB"
export MERCHANT_BAD="$MERCHANT_BAD_PUB"
export OWNER_SECRET="$(stellar keys secret owner)"
export AGENT_SECRET="$(stellar keys secret agent)"

npm install
npm run demo
```

Setting any of `CONTRACT_ID`, `TOKEN_ID`, `MERCHANT_OK`, or `MERCHANT_BAD` runs the proof runner against that deployment instead of the committed metadata. Caps, daily spend, and balances are always read from chain. For the committed deployment, copy `.env.example` to `.env` and populate `OWNER_SECRET` and `AGENT_SECRET` from the local Stellar CLI keystore.

<details>
<summary>First-run demo output</summary>

```text
> peculium@0.1.0 demo
> node --env-file-if-exists=.env scripts/demo.ts

Peculium Testnet demo
  network         : testnet (Test SDF Network ; September 2015)
  rpc             : https://soroban-testnet.stellar.org
  contract        : CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV
  explorer        : https://stellar.expert/explorer/testnet/contract/CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV
  token           : PUSD (7 decimals) CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B
  agent           : GABEO375TNHBEPR42J33MCCNHYKRHDTK4SOAB3G2F6QLYDNJEL2EEJQK

[a] Initial policy state read from Testnet
  owner           : GDX7QTRWM4FQV3ETJJCUUTET6XM2W5KI26JGIH5E3NNH6GXCUSY2X7IO
  agent           : GABEO375TNHBEPR42J33MCCNHYKRHDTK4SOAB3G2F6QLYDNJEL2EEJQK
  per_tx_cap      : 5.0000000 PUSD (50000000 base units)
  daily_cap       : 100.0000000 PUSD (1000000000 base units)
  daily_spend     : day 20808, spent 0.0000000 PUSD (0 base units)
  wallet balance  : 1000000.0000000 PUSD (10000000000000 base units)
  merchant_ok bal : 0.0000000 PUSD (0 base units)
  merchant_bad bal: 0.0000000 PUSD (0 base units)

[b] Valid transfer: 2.0000000 PUSD -> merchant_ok GAWCCY5OZUA6DGLKL7VWY5YQ4DFFJBBMHXN2SXY5IDPLVQYCKNFADH3F
  simulation (enforce): ok
  submitted tx        : 38c0e891d2922e86a85bb2cb545ec98d4a2f2c7b4259c03e929038a2c809b753
  explorer            : https://stellar.expert/explorer/testnet/tx/38c0e891d2922e86a85bb2cb545ec98d4a2f2c7b4259c03e929038a2c809b753
  status              : SUCCESS

[c] Blocked overspend: 6.0000000 PUSD -> merchant_ok (per_tx_cap is 5.0000000 PUSD)
  simulation (enforce): rejected by RPC — transaction not submitted
  raw RPC host error  : HostError: Error(Auth, InvalidAction)
  diagnostic events   :
    CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV: topics=["error",{"type":"contract","code":3}] data="escalating Ok(ScErrorType::Contract) frame-exit to Err"
    CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B: topics=["error",{"type":"system","errorType":"sceAuth","code":6,"value":"scecInvalidAction"}] data=["failed account authentication with error","CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV",{"type":"contract","code":3}]
  contract error      : ExceedsPerTxCap (Error(Contract, #3))

[d] Blocked rogue merchant: 1.0000000 PUSD -> merchant_bad GDERKBSWGLA3X4LEF4RK5OIMH2ZQCFVFVN25PXPOHXGCTLAS63Z3JS6N
  simulation (enforce): rejected by RPC — transaction not submitted
  raw RPC host error  : HostError: Error(Auth, InvalidAction)
  diagnostic events   :
    CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV: topics=["error",{"type":"contract","code":6}] data="escalating Ok(ScErrorType::Contract) frame-exit to Err"
    CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B: topics=["error",{"type":"system","errorType":"sceAuth","code":6,"value":"scecInvalidAction"}] data=["failed account authentication with error","CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV",{"type":"contract","code":6}]
  contract error      : MerchantNotAllowed (Error(Contract, #6))

[e] Blocked approve bypass: approve(wallet -> merchant_bad, 1.0000000 PUSD, live_until_ledger 6378544)
  simulation (enforce): rejected by RPC — transaction not submitted
  raw RPC host error  : HostError: Error(Auth, InvalidAction)
  diagnostic events   :
    CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV: topics=["error",{"type":"contract","code":7}] data="escalating Ok(ScErrorType::Contract) frame-exit to Err"
    CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B: topics=["error",{"type":"system","errorType":"sceAuth","code":6,"value":"scecInvalidAction"}] data=["failed account authentication with error","CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV",{"type":"contract","code":7}]
  contract error      : FunctionNotAllowed (Error(Contract, #7))

[f] Updated policy state read back from Testnet
  daily_spend       : day 20808, spent 2.0000000 PUSD (20000000 base units)
  wallet balance    : 999998.0000000 PUSD (9999980000000 base units)
  merchant_ok bal   : 2.0000000 PUSD (20000000 base units)
  merchant_bad bal  : 0.0000000 PUSD (0 base units)
  merchant_bad allow: 0.0000000 PUSD (0 base units)

  PASS  daily spend increased by exactly the submitted transfer
  PASS  wallet balance decreased by exactly the submitted transfer
  PASS  merchant_ok balance increased by exactly the submitted transfer
  PASS  merchant_bad received nothing
  PASS  merchant_bad allowance is still zero
  PASS  blocked simulations left no state change

Demo complete: 1 live transaction submitted, 3 attempts rejected at RPC simulation.
```

</details>

### Agent integration

[`examples/agent-tool.ts`](examples/agent-tool.ts) exports `payMerchant({ token, recipient, amountPusd })` for LLM tool-calling loops. It simulates in `authMode: "enforce"` first and returns `{ ok: false, errorCode, errorName, rawHostError, message }` on policy denial so the agent loop can recover without an exception.

## Security and verification

- **Zero custody.** The smart account holds no private key. The owner controls policy, the agent is a revocable CAP-71 delegated signer, and every authorization is enforced on chain inside `__check_auth`.
- **No secret seeds in git.** `.env` is gitignored; `git grep -nE "S[A-Z2-7]{55}"` returns empty.
- **Static and live checks pass.** `12/12` Rust unit tests with zero warnings; `cargo test`, `stellar contract build`, and `apps/web` `npm run lint` / `npm run build` are clean; the dashboard passes WCAG AA and responsive checks at 375px and 1440px.
- **Ledger-day boundary tradeoff.** `daily_spend` resets on the fixed ledger-day boundary (`timestamp / 86,400`). Spending `100 PUSD` immediately before rollover and `100 PUSD` immediately after can move `200 PUSD` across the boundary. This is a deliberate storage and transaction-footprint tradeoff versus a rolling 24-hour ring buffer; lower the daily cap or add off-chain alerting if that burst window matters.
- **Native CAP-71 delegation on Protocol 27.** Peculium uses CAP-71 delegated signers (`AddressWithDelegates` and `__check_auth` delegation) so the Stellar host verifies delegated agent signatures in a single authorization flow without extra proxy contracts or double simulations.
- **Full threat surface and error codes `#1` through `#9`.** See the [security model](https://peculiumos.vercel.app/security).

<p align="center">MIT License · Built on Stellar Soroban · peculiumos.vercel.app</p>
