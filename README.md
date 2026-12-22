# Peculium

A delegated AI-agent policy wallet on Stellar, built as a Soroban custom account (smart wallet), plus a reproducible Testnet proof runner.

The owner sets spending policy; an AI agent (a delegated `Address`, via CAP-71 delegated signers) can only move allowlisted tokens to allowlisted merchants, bounded by a per-transaction cap and a daily cap anchored to the ledger clock. `__check_auth` enforces the full `(token_contract, function_symbol, recipient)` policy and rejects everything else.

See [AGENTS.md](AGENTS.md) for the agreed constraints, error codes, and verification requirements.

## Layout

```text
.
├── contracts
│   └── peculium
│       ├── src
│       │   ├── lib.rs      # contract implementation (#![no_std])
│       │   └── test.rs     # host unit tests
│       └── Cargo.toml
├── scripts
│   └── demo.ts             # Testnet proof runner (npm run demo)
├── apps
│   └── web                 # read-only Next.js dashboard (App Router + TypeScript)
├── deployments
│   └── testnet.json        # non-secret Testnet deployment metadata
├── Cargo.toml              # workspace root (soroban-sdk = "30.0.0")
├── package.json            # @stellar/stellar-sdk 17.5.0, "demo" script
├── .env.example            # variable names only; .env is gitignored
├── AGENTS.md
└── README.md
```

## Contract API

| Function | Auth | Purpose |
|---|---|---|
| `__constructor(owner, per_tx_cap, daily_cap)` | — | One-time setup; validates caps (`InvalidPolicy`). |
| `set_agent(agent)` | owner | Register/rotate the delegated agent; rejects self/mutual delegation loops (`DelegationLoop`). |
| `revoke_agent()` | owner | Remove the agent; later authorizations fail with `AgentRevoked`. |
| `set_caps(per_tx_cap, daily_cap)` | owner | Update caps (`InvalidPolicy` if not `0 < per_tx_cap <= daily_cap`). |
| `allow_merchant(token, merchant)` | owner | Allow a `(token, recipient)` pair (idempotent). |
| `revoke_merchant(token, merchant)` | owner | Remove a pair; the token stops being known when its last pair is removed. |
| `agent()`, `per_tx_cap()`, `daily_cap()`, `daily_spend()` | — | Read-only policy views. |
| `__check_auth(payload, signature, contexts)` | host | Enforce policy and forward authorization to the registered agent. |

## Build and test

Run from the repository root on macOS, Linux, WSL, or Windows. Prerequisites: Rust stable with the `wasm32v1-none` target (`rustup target add wasm32v1-none`) and `stellar-cli` 30.1.0.

```sh
cargo test                 # 12 unit tests, zero warnings
stellar contract build     # → target/wasm32v1-none/release/peculium.wasm
```

`test.rs` drives the wallet through a real Stellar Asset Contract with explicit authorization entries carrying delegated signers, so the tests exercise the same `require_auth` → `__check_auth` → `delegate_auth` path as on-chain transactions. Because the host masks `__check_auth` failures as opaque auth errors at the call boundary, assertions on the typed error variant read the wallet's contract error from the host diagnostic events.

## Testnet deployment

All values below are also machine-readable in [deployments/testnet.json](deployments/testnet.json).

| Item | Value |
|---|---|
| Network | Stellar Testnet (`Test SDF Network ; September 2015`) |
| RPC | `https://soroban-testnet.stellar.org` |
| Contract ID | `CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV` |
| Explorer | https://stellar.expert/explorer/testnet/contract/CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV |
| WASM hash | `807b1685432f40c416bf2d6bf5f189d5ffda808f8c7b57c4120aadce24a101a5` |
| WASM file | `target/wasm32v1-none/release/peculium.wasm` (9,902 bytes) |
| Token | `PUSD:GDX7QTRWM4FQV3ETJJCUUTET6XM2W5KI26JGIH5E3NNH6GXCUSY2X7IO` — a throwaway test token (7 decimals), **not** real USDC |
| Token SAC | `CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B` |
| Policy | `per_tx_cap` 5 PUSD (`50000000`), `daily_cap` 100 PUSD (`1000000000`), allowlist `(PUSD SAC, merchant_ok)` |
| Wallet balance | 1,000,000 PUSD minted to the wallet contract |

Throwaway Testnet identities (generated with `stellar keys generate <name> --network testnet --fund`; only public keys are recorded here, the secrets live in the local CLI keystore and `.env`):

| Identity | Public key |
|---|---|
| `owner` (also PUSD issuer/admin) | `GDX7QTRWM4FQV3ETJJCUUTET6XM2W5KI26JGIH5E3NNH6GXCUSY2X7IO` |
| `agent` | `GABEO375TNHBEPR42J33MCCNHYKRHDTK4SOAB3G2F6QLYDNJEL2EEJQK` |
| `merchant_ok` | `GAWCCY5OZUA6DGLKL7VWY5YQ4DFFJBBMHXN2SXY5IDPLVQYCKNFADH3F` |
| `merchant_bad` | `GDERKBSWGLA3X4LEF4RK5OIMH2ZQCFVFVN25PXPOHXGCTLAS63Z3JS6N` |

### Setup transactions (all submitted on Testnet)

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

The market merchants need a classic trustline because the Stellar Asset Contract pays G-address recipients through their trustline entries (a missing trustline reverts with `TrustlineMissingError`, SAC code 13).

### Reproducing the deployment (fresh clone)

Prerequisites: Rust stable with the `wasm32v1-none` target (`rustup target add wasm32v1-none`), `stellar-cli` 30.1.0, and Node 22.18+ (verified on 24.13). Run from the repository root in bash or zsh:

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
```

Then run the proof runner against the new deployment from the same shell. Export every variable before `npm run demo`; `CONTRACT_ID` and `TOKEN_ID` are the values captured above:

```sh
export CONTRACT_ID TOKEN_ID
export MERCHANT_OK="$MERCHANT_OK_PUB"
export MERCHANT_BAD="$MERCHANT_BAD_PUB"
export OWNER_SECRET="$(stellar keys secret owner)"
export AGENT_SECRET="$(stellar keys secret agent)"

npm install
npm run demo
```

With any of `CONTRACT_ID`, `TOKEN_ID`, `MERCHANT_OK`, or `MERCHANT_BAD` set, `scripts/demo.ts` uses those values instead of `deployments/testnet.json` and does not compare the owner/agent keys against the committed metadata. The committed `deployments/testnet.json` and the web dashboard still point at the original contract; to point the dashboard at your new deployment, update `deployments/testnet.json` and run `npm run build` in `apps/web` (its `prebuild` step refreshes `apps/web/data/testnet.json`).

## Proof runner (`npm run demo`)

Requires Node.js 22.18+ (verified on 24.13; uses `--env-file-if-exists` and unflagged native TypeScript type stripping) and `@stellar/stellar-sdk` 17.5.0.

By default `npm run demo` verifies the committed Testnet contract in `deployments/testnet.json` (`CBNVVJ3J…IUGV`) and requires `OWNER_SECRET` and `AGENT_SECRET` to match the owner and agent recorded there. Running it against that existing Testnet contract therefore requires the original throwaway secrets, which are not committed; a fresh clone does not have those identities in its local Stellar CLI keystore. To run against your own clean deployment, follow [Reproducing the deployment (fresh clone)](#reproducing-the-deployment-fresh-clone) above and export the override variables it lists.

```sh
npm install
cp .env.example .env   # then fill OWNER_SECRET and AGENT_SECRET (see below)
npm run demo
```

`.env` is gitignored and holds only the throwaway owner and agent secrets. Export them from the local Stellar CLI keystore:

```sh
stellar keys secret owner   # -> OWNER_SECRET
stellar keys secret agent   # -> AGENT_SECRET
```

Optional overrides (documented in `.env.example`): `CONTRACT_ID`, `TOKEN_ID`, `MERCHANT_OK`, `MERCHANT_BAD`. When any is set, the runner uses the override values (falling back to `deployments/testnet.json` for the rest) and skips the key-versus-metadata check. Caps, daily spend, and balances are always read from the chain, so any valid policy works. `OWNER_SECRET` and `AGENT_SECRET` are required in both modes. The merchant identities never sign anything in the demo, so their secrets are not needed.

What the runner does:

- **[a] Initial policy state** — reads `agent`, `per_tx_cap`, `daily_cap`, `daily_spend`, and PUSD balances straight from Testnet via RPC simulation.
- **[b] Valid 2 PUSD transfer to `merchant_ok`** — builds a CAP-71 `AddressWithDelegates` authorization entry for the wallet (delegated signer = `agent`, signed by the agent key), simulates it in `enforce` auth mode, assembles it with the simulated footprint/resource fee, signs the envelope with `owner`, **submits it to Testnet**, and waits for `SUCCESS`. Prints the real tx hash and Stellar Expert URL.
- **[c] Overspend attempt (6 PUSD > 5 PUSD per-tx cap)** — an RPC `simulateTransaction` call in `enforce` mode; the host runs the wallet's `__check_auth` and rejects with `Error(Contract, #3)` = `ExceedsPerTxCap`. Never submitted.
- **[d] Rogue merchant attempt (1 PUSD to `merchant_bad`)** — same simulated flow, rejected with `Error(Contract, #6)` = `MerchantNotAllowed`. Never submitted.
- **[e] `approve` bypass attempt** — same simulated flow calling `approve(wallet → merchant_bad, 1 PUSD, …)`, rejected with `Error(Contract, #7)` = `FunctionNotAllowed`. Never submitted.
- **[f] State read back** — confirms the daily spend counter moved by exactly the one submitted transfer, and that the three blocked simulations changed nothing (daily spend delta, merchant balances, zero allowance).

### Honest note: live transactions vs simulated rejections

- **Live submitted transactions:** only the 2 PUSD transfer in [b] (plus the setup transactions listed above). [b] has a real Testnet tx hash and Stellar Expert link, and its effects are in ledger state.
- **Simulated rejections:** [c], [d], and [e] are never signed into envelopes and never sent to the network. They are real `simulateTransaction` calls (`authMode: "enforce"`) against current Testnet ledger state, so the Soroban host executes the token contract and the wallet's `__check_auth` and rejects them for real — but no transaction hash exists for them and no state changes.
- **About the raw host error:** the RPC's top-level `error` string is `HostError: Error(Auth, InvalidAction)` because the host deliberately masks custom-account `__check_auth` failures as an opaque auth error at the call boundary. The wallet's typed error code is preserved in the simulation's diagnostic events (`topics=["error",{"type":"contract","code":3}]` etc.), which the runner prints verbatim alongside the decoded error name (`ExceedsPerTxCap`, `MerchantNotAllowed`, `FunctionNotAllowed`).

### Safe re-runs

`npm run demo` never re-deploys or re-initializes anything. Each run builds a fresh delegated auth entry with a random nonce (so it cannot collide with a nonce an earlier run consumed) and reads a fresh source-account sequence number, then submits one new 2 PUSD transfer. The daily counter therefore rises by 2 PUSD per run; the 100 PUSD daily cap allows 50 runs per ledger day, and the script pre-checks the remaining daily allowance and exits with a clear message instead of submitting a doomed transfer. The runner was executed twice back-to-back: the first run moved `daily_spend` from 0 to 2 PUSD (`38c0e891…`), the second from 2 to 4 PUSD (`8b09dbcf64e4c5a4bfa094706f8cee74bde10f49dcc01881c159ea9674e52584`), with all blocked-attempt checks still passing.

### Demo output (first run, exact)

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

## Web dashboard (`apps/web`)

A read-only Next.js 16 App Router dashboard in TypeScript. It reads live policy state directly from Stellar Testnet RPC with `@stellar/stellar-sdk` 17.5.0 and reads deployment metadata from the bundled `apps/web/data/testnet.json`. There is no database, no backend API, no wallet extension, and no runtime request to an external font or script host.

### Layout and visual system

The page follows the layout architecture of deepjudge.ai from top to bottom:

1. Mint top announcement strip with the Contract ID linked to Stellar Expert.
2. Sticky primary nav: dark rounded pill, octagonal P mark and Peculium wordmark, center links (Policy, Security, Architecture, Verify dropdown, Resources dropdown), Inspect Live State CTA, and a full-height mobile drawer triggered by Menu and closed by Close.
3. Editorial hero: serif headline, two-line subtitle, mono anchor line, and a live 3D bounded ledger tape below. Monolithic transaction blocks ride an isometric stone rail beneath a crimson per-tx cap plane; compliant blocks stay under the ceiling, the leading block carries a pulsing matte mint cap, and over-limit blocks turn translucent crimson above the plane, separate, and clip as they pass the cap gate. Hover or pointer focus pauses the conveyor and shows a compact approved or rejected readout. Reduced motion renders a static frame.
4. `what is peculium` origin strip with the Unbounded Key | __check_auth switch and crossfading comparison panel (prompt injection, infinite loop, rogue transfer).
5. Threat cluster (Prompt Injection, Infinite Loops, Rogue Merchant, Drained Treasury, Arbitrary Calls) around the centered headline, plus three outcome cards (Per-Tx Cap, Daily Spend Limit, Allowlist Gate).
6. Core capability one: Enforce policy before execution. Live readout of owner, agent, caps, balances, allowlisted token and merchant, allowed function `transfer`, daily spend with an animated budget bar, ledger sequence, copy buttons, and a Refresh live state button that re-runs the RPC reads on the server.
7. Core capability two: Restrict what agents can sign, send, and invoke. Three interactive cards, then the Verify every rule against live Testnet split with an interactive DOM policy flow diagram (Agent signs, __check_auth, Cap check, Allowlist check, Approved, Rejected) where hover or click shows the exact check and error code.
8. Oversized metrics row: 12 tests, live per-tx cap, live daily cap, 3 checks, and 100 percent policy logic inside `__check_auth`, with count-up on scroll.
9. Verification ledger: All, Confirmed, Rejected filter tabs with an animated underline, three-column cards for the two live 2 PUSD transfers (LIVE badge, copy hash, Stellar Expert link) and the three simulated enforce-mode rejections (SIMULATED badge, rule triggered, expandable technical trace with the raw RPC host error and exact diagnostic events).
10. Dark technical documentation band with three cards (Security Model and Threat Surface, Reproducing the Testnet Deployment, Running the Enforce-Mode Demo Script).
11. Pre-footer call to action: verify it, Beyond trust, enforcement, View security model, Open GitHub repo.
12. Three-column footer (Protocol, Verify, Connect) and legal row (2026 Peculium, MIT License, Stellar Testnet).

The Peculium palette is #F6F4F1 page surface, #EBE9E4 secondary and stat card surface, #111110 primary black text, #55524C muted text, #D3CFC7 hairline borders and dividers, #0E0F0E dark nav pill, docs band, and footer, #C9FFF0 matte mint accent paired with #0E0F0E text, #0A5C46 mint text on light surfaces, and #FF0033 crimson for rejection states and the 3D hero ceiling plane with #FFF0F3 alert tint. Radii stay 4px to 12px with no gradients, glassmorphism, or glow. The reference site uses the proprietary Suisse Works, Suisse Intl, and Suisse Intl Mono families; this build loads their licensed Google Fonts equivalents through `next/font/google`, self-hosted at build time: Newsreader for display serif, Instrument Sans for interface text, and DM Mono for labels, amounts, and code.

The attached octagonal P mark is the only logo. It lives in `components/LogoMark.tsx` (header and footer lockup), `app/icon.svg` (favicon, dark rounded square with the white mark, no text), and `public/og-image.png` (1200 by 630 social image, rendered from the same mark). No text is baked into the icon file.

### Interactive modal: Inspect Live State

The nav CTA opens a modal with backdrop fade and scale transition, Escape close, focus trap, scroll lock, and focus restoration to the trigger. On open it calls a server action that reads fresh policy state from Testnet RPC. It contains:

- Live summary: agent, per-tx cap, daily cap, daily spend used, remaining budget bar, ledger day, and the current ledger.
- Fetch live ledger button that calls Stellar Testnet RPC `getLatestLedger` directly from the browser (allowed by the Content Security Policy connect-src list).
- A working __check_auth policy simulator: recipient (merchant_ok or merchant_bad), function (transfer, approve, transfer_from), and amount in PUSD. Evaluate policy applies the contract guard order against the remaining daily budget: FunctionNotAllowed, MerchantNotAllowed, ExceedsPerTxCap, ExceedsDailyCap, then Approved. Approved runs reduce the session budget; every run is appended to the session trace log.

The simulator is a simulation only. It sends no transaction and mutates no chain state.

### Routes

| Route | Contents |
|---|---|
| `/` | Landing dashboard with the sections above. Dynamic rendering (`force-dynamic`) so every value is read at request time. |
| `/security` | Security model page in the same visual system: authentication path, policy checks, error table 1 to 9, limits, verification commands. |
| `/sitemap.xml`, `/robots.txt` | Generated from `NEXT_PUBLIC_SITE_URL` by `app/sitemap.ts` and `app/robots.ts`. |
| `/og-image.png` | Static 1200 by 630 Open Graph and Twitter image. |
| `/icon.svg` | Octagonal P favicon. |
| `/llms.txt` | Plain-text summary of Peculium, Contract ID, network, routes, error codes, and verification steps. |

### Run the dashboard

```sh
cd apps/web
npm install
npm run build     # runs prebuild sync, then next build; zero TypeScript or lint errors
npm run lint
npm run start     # http://localhost:3000
```

Environment variables (documented in root `.env.example`; set them in `apps/web/.env.local` or in the hosting build environment):

- `NEXT_PUBLIC_SITE_URL` - canonical HTTPS origin without a trailing slash, e.g. `https://peculium.example`. Used for canonical links, Open Graph URLs, `sitemap.xml`, `robots.txt`, and JSON-LD. Replace the default before deploying.
- `NEXT_PUBLIC_GSC_VERIFICATION` - Google Search Console HTML-tag verification content value. When set, the layout emits `<meta name="google-site-verification" content="...">`; when empty, the tag is omitted.

`apps/web` is self-contained for hosting (for example Vercel with Root Directory = `apps/web`): `lib/deployments.ts` imports the committed `apps/web/data/testnet.json`, which is bundled into the build. `npm run build` runs a `prebuild` step (`scripts/sync-deployments.mjs`) that copies the repo-root `deployments/testnet.json` over that file when the full repository is present; when only `apps/web` is available on the host, the committed copy is used as-is and the build and runtime never read outside the app directory. `next.config.ts` pins the Turbopack root to `apps/web`.

### Verification

- `npm run lint` and `npm run build` in `apps/web`: clean, zero TypeScript errors, zero lint errors.
- Lighthouse via the browser audit on `/` and `/security`: Accessibility 1.0, Best Practices 1.0, SEO 1.0, zero failures.
- Copy audit of rendered text on both pages: zero em dashes, en dashes, middle dots, bullet dots, AI cliche words, numbered section badges, slashes in prose outside code, or trailing periods on headings, eyebrows, captions, buttons, or card titles. One h1 per page with strict h1 to h2 to h3 order.
- Metadata: unique title and description per page, canonical links, robots index and follow, JSON-LD WebSite and SoftwareApplication graph in head, Open Graph and Twitter summary_large_image with the 1200 by 630 image and alt text. Security headers include CSP with RPC and Horizon in connect-src, HSTS, nosniff, frame denial, referrer policy, permissions policy, and COOP.
- Responsive at 375x812 and 1440x900 with headless Chrome: `scrollWidth === innerWidth`, zero overflowing elements, mobile drawer and modal operable at 375px, modal fits within 355px, no console errors, and all reveal elements become visible after scrolling.
- All internal routes, anchors, and external Stellar Expert and GitHub links return HTTP 200.

## Secrets hygiene

- `.env` (owner/agent Testnet secrets) is gitignored, along with `.env.*`, `*.key`, `*.secret`, `*.pem`, `keys/`, `.secrets/`, `node_modules/`, `.next/`, and `target/`; `.env.example` contains only names and placeholders.
- Stellar CLI identities live outside the repo in the Stellar CLI config directory (on this project's setup, `~/.config/stellar/identity/`).
- `git grep -nE "S[A-Z2-7]{55}"` prints nothing: no secret seed is present in any tracked/staged file.
