# Agent instructions

## Project

Peculium — a delegated AI-agent policy wallet for Stellar, implemented as a Soroban custom account (smart wallet) in `contracts/peculium`.

- SDK: `soroban-sdk = "30.0.0"` (declared once in the workspace `Cargo.toml`, inherited by the contract crate)
- Target: `wasm32v1-none`, `#![no_std]`
- Contract crate: `contracts/peculium` (`src/lib.rs`, `src/test.rs`)

Everything below is an agreed constraint. Do not widen scope or relax these rules without the owner's explicit agreement.

## Environment

Works on macOS, Linux, WSL, or Windows from the repository root.

- Rust stable with the `wasm32v1-none` target: `rustup target add wasm32v1-none`
- Stellar CLI 30.1.0 (`stellar --version`)
- Node.js 22.18+ (verified on 24.13) for the proof runner and dashboard

## Commands

From the repository root:

```sh
cargo test                              # host unit tests, must pass with zero warnings
cargo test -p peculium                  # single crate
stellar contract build                  # produces target/wasm32v1-none/release/peculium.wasm
stellar contract build --package peculium
```

- `cargo test` must be warning-free; treat warnings as failures.
- Build Wasm only with `stellar contract build` (never `cargo build --target wasm32v1-none`); soroban-sdk 30 requires stellar-cli 30+.
- `stellar doctor` should report the Rust version and the `wasm32v1-none` target as available.

## Contract scope (agreed)

A delegated AI-agent policy wallet enforcing a strict `(token_contract, function_symbol, recipient)` allowlist inside `__check_auth`:

1. Policy and state
   - `Owner: Address`, set once in `__constructor` (never settable again).
   - Agent signer is a delegated `Address` (CAP-71 delegated signer), set and revocable by the owner. The wallet holds no key of its own: `__check_auth` forwards authorization to the registered agent via `env.custom_account().get_delegated_signers()` and `delegate_auth`.
   - Per-transaction cap (`i128`) and daily cap (`i128`). Valid policy: both caps `> 0` and `per_tx_cap <= daily_cap`; otherwise `InvalidPolicy`.
   - Daily spend counter anchored strictly to `env.ledger().timestamp() / 86_400` (never a caller-supplied timestamp); a change in day resets the counter.
   - Allowlist of permitted `(token_contract, recipient)` pairs, managed by the owner.
   - `__check_auth` permits only `transfer` calls where `from` is the wallet, the token and recipient are an allowlisted pair, and the amount is within the per-tx cap (summed across all contexts of the auth entry) and the daily cap (accumulated across the day).
   - Reject: `approve`, every other function symbol, non-contract auth contexts, unallowlisted tokens (`TokenNotAllowed`), unallowlisted recipients (`MerchantNotAllowed`), transfers not from the wallet (`Unauthorized`), missing/extra/wrong delegated signers (`Unauthorized`), negative amounts.
   - Reject self-delegation (wallet as its own agent) and delegation cycles such as mutual delegation (A's agent is B and B's agent is A) with `DelegationLoop`; the delegation-chain walk is bounded and fails closed.
   - The chain walk probes another address with `try_invoke_contract` only when `Address::executable()` reports a contract (`Wasm` or `StellarAsset`). In guest WASM any error returned by a host function traps the VM, and `try_call` on a plain account address (G…) fails inside the host function itself — never probe non-contract addresses.

2. Error enum (`#[contracterror]`, `#[repr(u32)]`, explicit codes, never renumber)

   | Variant | Code |
   |---|---|
   | `Unauthorized` | 1 |
   | `AgentRevoked` | 2 |
   | `ExceedsPerTxCap` | 3 |
   | `ExceedsDailyCap` | 4 |
   | `TokenNotAllowed` | 5 |
   | `MerchantNotAllowed` | 6 |
   | `FunctionNotAllowed` | 7 |
   | `DelegationLoop` | 8 |
   | `InvalidPolicy` | 9 |

3. Required unit tests (`contracts/peculium/src/test.rs`, run with `cargo test`)
   - Valid `transfer` within per-tx and daily caps to an allowlisted merchant
   - Rejection on amount > per-tx cap (`ExceedsPerTxCap`)
   - Rejection on cumulative spend > daily cap (`ExceedsDailyCap`)
   - Daily spend reset after advancing ledger timestamp by `86_400`
   - Rejection on unallowlisted merchant (`MerchantNotAllowed`)
   - Rejection on `approve` call (`FunctionNotAllowed`)
   - Rejection on unallowlisted token (`TokenNotAllowed`)
   - Rejection after owner revokes agent key (`AgentRevoked`)
   - Rejection on self-delegation / mutual-delegation loop (`DelegationLoop`)

4. Verification
   - `cargo test` passes with zero warnings.
   - `stellar contract build` produces the `.wasm` cleanly.

## Code rules

- Minimal, direct Rust; `#![no_std]` in `lib.rs`.
- Comments explain *why* (invariants, protocol edge cases), never *what*.
- No dead code, no unused imports, no speculative wrappers.
- One `#[contracttype]` storage-key enum per contract; small global state in `instance()`, unbounded allowlist entries in `persistent()` with TTL extension.
- Checked arithmetic for caps and spend accumulation (`checked_add`); fail with typed errors, never bare panics, except `__constructor` which aborts deployment with `panic_with_error!`.
- Owner-only functions authorize the stored `Owner` address via `require_auth()`.
- Never write state after an external call when it can be written before (`delegate_auth` is called after the spend record is committed; a failed host auth check reverts the whole invocation).

## Layout

- `Cargo.toml` — workspace root; `soroban-sdk` version and release profile live here
- `contracts/peculium/src/lib.rs` — contract implementation
- `contracts/peculium/src/test.rs` — host unit tests (real SAC token + explicit auth entries with delegated signers)
- `scripts/demo.ts` — Testnet proof runner (`npm run demo` at the repo root, `@stellar/stellar-sdk` 17.5.0, Node 22.18+)
- `deployments/testnet.json` — non-secret Testnet metadata (contract ID, WASM hash, token, public keys, setup tx hashes, demo transfer hashes); the single source for the dashboard and table links
- `apps/web` — read-only Next.js 16 App Router dashboard (TypeScript); reads Testnet RPC and the bundled `apps/web/data/testnet.json` directly. `apps/web/scripts/sync-deployments.mjs` runs as `prebuild` to refresh that copy from `deployments/testnet.json` when the full repo is present; the committed copy keeps `apps/web` self-contained (for example Vercel with Root Directory = `apps/web`)
- `.env.example` — variable names only (`OWNER_SECRET`, `AGENT_SECRET`, optional demo overrides `CONTRACT_ID`, `TOKEN_ID`, `MERCHANT_OK`, `MERCHANT_BAD`, plus `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GSC_VERIFICATION`); `.env` is gitignored
- `target/wasm32v1-none/release/peculium.wasm` — release artifact from `stellar contract build`

## Web dashboard constraints (`apps/web`)

- Read-only; no database, no backend API, no wallet extension. Client components are limited to the header and modal, the policy simulator, filter tabs, copy buttons, refresh action, and motion observers.
- Plain engineering copy only: no marketing adjectives, emojis, or filler.
- Stark high-contrast minimalist styling with the Peculium palette: `#F6F4F1` page surface, `#EBE9E4` secondary and stat card surface, `#111110` primary black text, `#55524C` muted text, `#D3CFC7` hairlines, `#0E0F0E` dark nav pill, docs band, and footer, `#C9FFF0` matte mint accent paired with `#0E0F0E` text, `#0A5C46` mint text on light surfaces, `#FF0033` crimson rejection state with `#FFF0F3` tint; serif display (Newsreader), sans interface text (Instrument Sans), mono labels and amounts (DM Mono) via `next/font/google`; no gradients, glassmorphism, or glow.
- The hero graphic is a live 3D bounded ledger tape in `components/LedgerTape.tsx` (lightweight Canvas 2D, no 3D library dependency) with a crimson per-tx cap plane, pulsing mint active block, crimson overshoot clipping, hover pause and readout, and a static reduced-motion frame.
- The octagonal P mark in `components/LogoMark.tsx` is the only brand logo, used in the header and footer lockup, `app/icon.svg`, and `public/og-image.png` with no text baked into the icon file.
- Visible copy rules: no em dashes, en dashes, decorative dots, slashes inside prose labels, numbered section badges, or trailing periods on headlines, eyebrows, captions, buttons, or card titles; no AI cliche vocabulary.
- Keep all 20 SEO/web checks from the dashboard task intact: `app/sitemap.ts`, `app/robots.ts`, no `noindex`, canonical per page, unique title/description per page, one `h1` with strict heading order, descriptive `alt`/generated OG image with width/height/alt, JSON-LD `WebSite` + `SoftwareApplication` in `<head>`, valid internal + external links, minimal client JS, 375px+ responsive, HTTPS canonical via `NEXT_PUBLIC_SITE_URL`, security headers in `next.config.ts`, lowercase slugs, OG/Twitter metadata, `NEXT_PUBLIC_GSC_VERIFICATION` documented in `.env.example`, and `public/llms.txt`.
- Verify with `npm run lint` and `npm run build` in `apps/web` (zero TypeScript or lint errors) and `git grep -nE "S[A-Z2-7]{55}"` (no secret seeds anywhere staged/tracked).

## Deploy (testnet, when asked)

```sh
OWNER_PUB=$(stellar keys address owner)
stellar contract deploy \
  --wasm target/wasm32v1-none/release/peculium.wasm \
  --source-account owner \
  --network testnet \
  --alias peculium \
  -- --owner "$OWNER_PUB" --per_tx_cap 50000000 --daily_cap 1000000000
```

Constructor arguments use `--arg-name value` after `--` (stellar-cli 30.1.0); the full copy-pasteable testnet setup (token, `set_agent`, `allow_merchant`, `mint`, trustlines) is in `README.md` under "Reproducing the deployment (fresh clone)".
