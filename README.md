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

A read-only Next.js 16 App Router dashboard (TypeScript, React Server Components, zero `"use client"` code). It reads the contract's live policy state directly from Stellar Testnet RPC with `@stellar/stellar-sdk` 17.5.0 and reads deployment metadata from `deployments/testnet.json`. There is no database, no backend API, no wallet extension, and no external font or script request. The page is server-rendered on demand (`dynamic = "force-dynamic"`), so balances, caps, daily spend, and ledger day reflect the latest ledger.

| Route | Contents |
|---|---|
| `/` | Header with project name, one-line description, `Stellar Testnet` badge, and Contract ID linked to Stellar Expert. Live policy state (owner, agent, PUSD SAC, allowlisted merchant, caps, wallet / `merchant_ok` / `merchant_bad` balances, daily budget meter). Verified transactions table (8 setup txs + the two live 2 PUSD demo transfers from `deployments/testnet.json`). Blocked attack proofs with the exact diagnostic event text from `scripts/demo.ts` and the `RPC Simulation Rejections (enforce mode) — not submitted on-chain.` label. Reproduce command block (`npm run demo`). |
| `/security` | Authentication path, policy checks in `__check_auth`, error-code table (1–9), limits and trust assumptions, verification commands. |
| `/sitemap.xml`, `/robots.txt` | Generated by `app/sitemap.ts` and `app/robots.ts` from `NEXT_PUBLIC_SITE_URL`. Indexing allowed, no `noindex`. |
| `/opengraph-image` | Generated 1200×630 PNG via `next/og` (`app/opengraph-image.tsx`), used for `og:image` and `twitter:image` on both pages. |
| `/llms.txt` | Plain-text summary of Peculium, Contract ID, network, routes, error codes, and verification steps (`apps/web/public/llms.txt`). |

### Run the dashboard

```sh
cd apps/web
npm install
npm run build     # zero TypeScript or lint errors
npm run lint
npm run start     # http://localhost:3000
```

Environment variables (documented in root `.env.example`; set them in `apps/web/.env.local` or in the hosting build environment):

- `NEXT_PUBLIC_SITE_URL` — canonical HTTPS origin without a trailing slash, e.g. `https://peculium.example`. Used for canonical links, Open Graph URLs, `sitemap.xml`, `robots.txt`, and JSON-LD. Replace the default before deploying.
- `NEXT_PUBLIC_GSC_VERIFICATION` — Google Search Console HTML-tag verification content value. When set, the layout emits `<meta name="google-site-verification" content="...">`; when empty, the tag is omitted.

`apps/web` is self-contained for hosting (for example Vercel with Root Directory = `apps/web`): `lib/deployments.ts` imports the committed `apps/web/data/testnet.json`, which is bundled into the build. `npm run build` runs a `prebuild` step (`scripts/sync-deployments.mjs`) that copies the repo-root `deployments/testnet.json` over that file when the full repository is present; when only `apps/web` is available on the host, the committed copy is used as-is and the build/runtime never reads outside the app directory. `next.config.ts` pins the Turbopack root to `apps/web`.

### SEO and web checks

- `sitemap.xml` and `robots.txt` via App Router metadata routes; both pages are listed and allowed.
- No `noindex` on public routes (`robots: index, follow` on `/` and `/security`).
- Absolute canonical link on each page via `alternates.canonical` + `metadataBase`; unique `<title>` and concise `<meta name="description">` per page.
- One `<h1>` per page (`Peculium Testnet dashboard`, `Security model`); strict `h1` → `h2` → `h3` order.
- No content images or inline SVGs to caption; the only raster asset is the generated 1200×630 Open Graph PNG with `og:image:alt`, width, and height. Favicon is a 290-byte `app/icon.svg`.
- JSON-LD `WebSite` + `SoftwareApplication` graph in `<head>`.
- Open Graph and Twitter `summary_large_image` metadata on both pages.
- Security headers in `next.config.ts`: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; `X-Powered-By` disabled.
- Minimal client JS: Next.js runtime plus one shared chunk; system font stack; no layout shifts (fixed grid, no late-injected widgets).
- Responsive down to 375px: verified with headless Chrome at 375×812 and 1440×900 (`document.documentElement.scrollWidth === 375`, no overflowing elements, clean console). The transactions table drops its Detail column under 640px; diagnostic events wrap instead of being clipped; addresses wrap inside cards.
- All internal links and anchors (`/#policy`, `/#transactions`, `/#blocked-attacks`, `/#reproduce`, `/security`, `/llms.txt`, `/sitemap.xml`, `/robots.txt`) and all Stellar Expert links in the verified transactions table and header return HTTP 200.
- Lighthouse (via the browser audit) on both `/` and `/security`: Accessibility 1.0, Best Practices 1.0, SEO 1.0, zero failures.

## Secrets hygiene

- `.env` (owner/agent Testnet secrets) is gitignored, along with `.env.*`, `*.key`, `*.secret`, `*.pem`, `keys/`, `.secrets/`, `node_modules/`, `.next/`, and `target/`; `.env.example` contains only names and placeholders.
- Stellar CLI identities live outside the repo in the Stellar CLI config directory (on this project's setup, `~/.config/stellar/identity/`).
- `git grep -nE "S[A-Z2-7]{55}"` prints nothing: no secret seed is present in any tracked/staged file.
