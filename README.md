<div align="center">

<a href="https://peculiumos.vercel.app/"><img src="./apps/web/app/icon.svg" alt="Peculium" width="68" height="68" /></a>

<h1>Peculium</h1>
 
**Bounded smart wallet for AI agents on Stellar Soroban.**

Peculium enforces spending policy at the account layer in `__check_auth` using native CAP-71 delegated signers (`AddressWithDelegates`). The smart account holds no private key; the owner registers a revocable agent signer that can only move allowlisted tokens to allowlisted recipients within per-tx and daily caps.

**Demo:** [Watch on YouTube](https://youtu.be/_BshCKObUmg)

[![Live app](https://img.shields.io/badge/Live_App-peculiumos.vercel.app-0E0F0E?style=flat-square)](https://peculiumos.vercel.app/)
[![Soroban contract](https://img.shields.io/badge/Soroban_Contract-Testnet-0A5C46?style=flat-square)](https://stellar.expert/explorer/testnet/contract/CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV)
![Tests](https://img.shields.io/badge/Tests-12_Passing-111110?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-55524C?style=flat-square)

[Live app](https://peculiumos.vercel.app/) · [Security model](https://peculiumos.vercel.app/security) · [Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV) · [Agent tool](./examples/agent-tool.ts) · [Quickstart](#quickstart)

</div>

<a href="https://peculiumos.vercel.app/"><img src="./apps/web/public/og-image.png" alt="Peculium - Bounded AI wallets enforced at the account layer" width="100%" /></a>

## What Peculium enforces

I built Peculium so an AI agent can receive a scoped spending credential without receiving the treasury key. Every authorization is routed through the wallet contract's `__check_auth` and must pass four checks before the token contract is allowed to execute:

1. **Function gate.** The context must be a `transfer` call with three arguments. `approve`, `transfer_from`, contract creation, malformed arguments, and negative amounts fail with `FunctionNotAllowed (#7)`.
2. **Allowlist gate.** The target token and recipient pair must exist in contract storage. Unknown tokens fail with `TokenNotAllowed (#5)`; unapproved recipients fail with `MerchantNotAllowed (#6)`.
3. **Per-tx cap.** Amounts are summed across all authorization contexts. A sum above `per_tx_cap` fails with `ExceedsPerTxCap (#3)`.
4. **Daily cap.** The cumulative spend for the current ledger day is checked before the spend record is written. A sum above `daily_cap` fails with `ExceedsDailyCap (#4)`.

The remaining errors are `Unauthorized (#1)` for a missing, extra, or wrong delegated signer; `AgentRevoked (#2)` when no agent is registered; `DelegationLoop (#8)` for self or mutual delegation; and `InvalidPolicy (#9)` when caps violate `0 < per_tx_cap <= daily_cap`.

![Peculium authorization path from CAP-71 agent signer through __check_auth gates to approved or rejected branches](./docs/architecture.svg)

![Unbounded key compared with Peculium across prompt injection, infinite loop, and rogue merchant](./docs/comparison.svg)

![Per-transaction cap ceiling and daily spend budget with approved and rejected transfers](./docs/policy-bounds.svg)

## Live deployment and proof

**App:** https://peculiumos.vercel.app/  
**Network:** Stellar Testnet (`Test SDF Network ; September 2015`)  
**Contract:** `CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV`  
**Token:** PUSD SAC `CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B` (7 decimals, throwaway test asset, not USDC)

| Role | Address |
|---|---|
| Owner | `GDX7QTRWM4FQV3ETJJCUUTET6XM2W5KI26JGIH5E3NNH6GXCUSY2X7IO` |
| Agent | `GABEO375TNHBEPR42J33MCCNHYKRHDTK4SOAB3G2F6QLYDNJEL2EEJQK` |
| `merchant_ok` | `GAWCCY5OZUA6DGLKL7VWY5YQ4DFFJBBMHXN2SXY5IDPLVQYCKNFADH3F` |
| `merchant_bad` | `GDERKBSWGLA3X4LEF4RK5OIMH2ZQCFVFVN25PXPOHXGCTLAS63Z3JS6N` |

I configured the constructor policy at `5 PUSD` per-tx cap (`50000000` base units) and `100 PUSD` daily cap (`1000000000` base units) with `(PUSD SAC, merchant_ok)` allowlisted. The verified owner transaction [`set_caps(40000000, 1000000000)`](https://stellar.expert/explorer/testnet/tx/e6a92ca9fbcd6059b27159d3106fca54bc3ce673efa7d6f6625c12468f7d4a45) on ledger `6486474` paid `0.0003407 XLM` (`3407` stroops) and currently sets the live per-tx cap to `4 PUSD`; the live daily cap remains `100 PUSD`. The dashboard reads both caps directly from Testnet RPC.

| Verified behavior | Result |
|---|---|
| Owner `set_caps(40000000, 1000000000)` | [`e6a92ca9fbcd6059b27159d3106fca54bc3ce673efa7d6f6625c12468f7d4a45`](https://stellar.expert/explorer/testnet/tx/e6a92ca9fbcd6059b27159d3106fca54bc3ce673efa7d6f6625c12468f7d4a45), ledger `6486474`, `SUCCESS` |
| Valid `2 PUSD` transfer to `merchant_ok` | [`38c0e891d2922e86a85bb2cb545ec98d4a2f2c7b4259c03e929038a2c809b753`](https://stellar.expert/explorer/testnet/tx/38c0e891d2922e86a85bb2cb545ec98d4a2f2c7b4259c03e929038a2c809b753), `SUCCESS` |
| Valid `2 PUSD` transfer to `merchant_ok` | [`8b09dbcf64e4c5a4bfa094706f8cee74bde10f49dcc01881c159ea9674e52584`](https://stellar.expert/explorer/testnet/tx/8b09dbcf64e4c5a4bfa094706f8cee74bde10f49dcc01881c159ea9674e52584), `SUCCESS` |
| Overspend `6 PUSD` (`ExceedsPerTxCap #3`) | Enforce-mode RPC simulation, rejected before submission |
| Rogue recipient `1 PUSD` to `merchant_bad` (`MerchantNotAllowed #6`) | Enforce-mode RPC simulation, rejected before submission |
| Approval bypass `approve(merchant_bad, 1 PUSD)` (`FunctionNotAllowed #7`) | Enforce-mode RPC simulation, rejected before submission |

The web dashboard and agent tool use `simulateTransaction` with `authMode: "enforce"` so the host executes `__check_auth` against current ledger state. The host masks custom-account failures as `Error(Auth, InvalidAction)`; both the dashboard and `scripts/demo.ts` decode the typed contract code from diagnostic events. Simulations do not mutate state.

WASM: `807b1685432f40c416bf2d6bf5f189d5ffda808f8c7b57c4120aadce24a101a5` (`9,902 bytes`).

## Quickstart

### Run the web app

Requires Node.js 22.18+.

```sh
cd apps/web
npm install
npm run build
npm run start
```

`npm run build` runs the prebuild sync from `deployments/testnet.json` into `apps/web/data/testnet.json` when the full repository is present. Set `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS origin and optionally `NEXT_PUBLIC_GSC_VERIFICATION` for the Google Search Console verification tag.

The modal's **Inspect live state** flow calls Testnet RPC directly for live policy reads, an enforce-mode policy simulator, and an optional **Connect Wallet** path using Stellar Wallets Kit V3 (`@stellar-wallets-kit/kit`). Owner controls support `set_caps`, `allow_merchant`, `revoke_merchant`, and `revoke_agent` with a two-step revoke confirmation; non-owner addresses are read-only.

### Run the agent tool

[`examples/agent-tool.ts`](./examples/agent-tool.ts) exports `payMerchant({ token, recipient, amountPusd })` for LLM tool-calling loops. It reads `AGENT_SECRET` from the environment, uses optional `OWNER_SECRET` as the fee source when present, and falls back to `deployments/testnet.json` for `CONTRACT_ID` and `RPC_URL` unless `CONTRACT_ID` or `RPC_URL` is set.

```sh
export AGENT_SECRET="$(stellar keys secret agent)"
export OWNER_SECRET="$(stellar keys secret owner)" # optional fee source

node --input-type=module -e '
import { payMerchant } from "./examples/agent-tool.ts";
const result = await payMerchant({
  token: "CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B",
  recipient: "GAWCCY5OZUA6DGLKL7VWY5YQ4DFFJBBMHXN2SXY5IDPLVQYCKNFADH3F",
  amountPusd: "2",
});
console.log(result);
'
```

On a policy denial it returns structured JSON instead of throwing: `{ ok: false, errorCode, errorName, rawHostError, message }`. On success it assembles, signs, submits, polls for `SUCCESS`, and returns `{ ok: true, txHash, explorerUrl }`.

### Build and test the contract

Requires Rust stable with the `wasm32v1-none` target (`rustup target add wasm32v1-none`) and `stellar-cli` 30.1.0.

```sh
cargo test                 # 12 host unit tests, zero warnings
stellar contract build     # target/wasm32v1-none/release/peculium.wasm
```

`scripts/demo.ts` is the Testnet proof runner (`npm run demo` with `OWNER_SECRET` and `AGENT_SECRET` in `.env`).

## Security notes

- **Native CAP-71 delegation.** Peculium uses the CAP-71 Protocol 27 delegation model (`AddressWithDelegates` and `__check_auth` delegation), so the Stellar host verifies the delegated agent signature inside a single authorization flow. No proxy contracts and no double simulations are required.
- **Fixed ledger-day boundary tradeoff.** `daily_spend` resets when the ledger timestamp crosses a `86,400`-second day boundary. Spending `100 PUSD` immediately before rollover and `100 PUSD` immediately after can move `200 PUSD` across the boundary. I chose this fixed-day counter over a rolling 24-hour ring buffer as a deliberate storage and transaction-footprint tradeoff; lower the daily cap or add off-chain alerting if that burst window matters to your deployment.
- **Masked host errors.** The Soroban host reports custom-account `__check_auth` failures as `Error(Auth, InvalidAction)`. The typed contract error remains in diagnostic events, which the dashboard, proof runner, and agent tool decode.
- **No secret seeds in git.** `.env` is gitignored; `git grep -nE "S[A-Z2-7]{55}"` returns empty. The deployed contract has no upgrade path and the owner address is written once in `__constructor`.

Full guarantees and the error table are on the [security model](https://peculiumos.vercel.app/security) page.

## Repository layout

```text
contracts/peculium/src/   # Soroban contract (#![no_std]) and host unit tests
apps/web/                 # Next.js 16 dashboard, RPC simulator, wallet controls
scripts/demo.ts           # Testnet proof runner
examples/agent-tool.ts    # LLM tool-calling payment wrapper
deployments/testnet.json  # Non-secret deployment constants
docs/                     # architecture.svg, comparison.svg, policy-bounds.svg
AGENTS.md                 # Project constraints and verification checklist
README.md
```

Relevant repo links: [agent tool](./examples/agent-tool.ts), [contract](./contracts/peculium/src/lib.rs), [tests](./contracts/peculium/src/test.rs), [dashboard](./apps/web), [deployment metadata](./deployments/testnet.json), [GitHub repository](https://github.com/dexarxbt/peculium).

<p align="center">Built by a solo developer on Stellar Soroban · MIT License</p>
