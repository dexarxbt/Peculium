import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CopyButton } from "@/components/CopyButton";
import { PolicyFlow } from "@/components/PolicyFlow";
import { RefreshStateButton } from "@/components/RefreshStateButton";
import { StatCounter } from "@/components/StatCounter";
import { ThreatSwitch } from "@/components/ThreatSwitch";
import { VerificationLedger } from "@/components/VerificationLedger";
import { readPolicy } from "@/lib/chain";
import { loadDeployment } from "@/lib/deployments";
import { formatAmount, formatUnits, meterWidth, percent } from "@/lib/format";
import { githubDemo, githubReadme, githubRepo, siteName } from "@/lib/site";

export const dynamic = "force-dynamic";

const shareTitle = "Peculium - Bounded AI wallets enforced at the account layer";
const shareDescription =
  "Peculium is a delegated agent policy wallet on Stellar Testnet. Inspect live on-chain caps, daily spend, allowlisted merchants, confirmed transfers, and enforced rejection proofs.";
const shareAlt = "Peculium octagonal P mark beside the headline Bounded AI wallets enforced at the account layer";

export const metadata: Metadata = {
  title: { absolute: shareTitle },
  description: shareDescription,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName,
    locale: "en_US",
    url: "/",
    title: shareTitle,
    description: shareDescription,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: shareAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: shareTitle,
    description: shareDescription,
    images: ["/og-image.png"],
  },
};

const BAR_PATTERN = [
  0, 2, 0, 0, 1, 0, 4, 0, 3, 0, 0, 2, 1, 0, 0, 3, 0, 4, 2, 0, 0, 1, 0, 2, 0, 0, 3, 4, 0, 1, 0, 0, 2, 0, 3, 0, 1,
  0, 4, 0, 2, 0, 0, 1, 3, 0, 2, 0, 0, 4, 1, 0, 3, 0, 2, 0, 0, 1, 0, 4, 2, 0, 0, 3, 1, 0, 2, 0, 4, 0, 0, 1,
];
const HERO_BARS = Array.from({ length: 78 }, (_, index) => BAR_PATTERN[index % BAR_PATTERN.length]);

function heroDelay(ms: number): CSSProperties {
  return { ["--d" as string]: `${ms}ms` };
}

function stagger(index: number): CSSProperties {
  return { ["--i" as string]: String(index) };
}

const THREAT_CHIPS = [
  { label: "Prompt Injection", className: "chip-a" },
  { label: "Infinite Loops", className: "chip-b" },
  { label: "Rogue Merchant", className: "chip-c" },
  { label: "Drained Treasury", className: "chip-d" },
  { label: "Arbitrary Calls", className: "chip-e" },
];

const FEATURES = [
  {
    label: "Recipient gate",
    title: "Token and Merchant Allowlist",
    text: "Only an allowlisted token contract paired with an allowlisted recipient can pass the pair lookup in contract storage",
    visual: "allowlist",
  },
  {
    label: "Function gate",
    title: "Function-Level Gate",
    text: "The authorization context must be a transfer call with three arguments. approve, transfer_from, and every other symbol are rejected",
    visual: "function",
  },
  {
    label: "Budget window",
    title: "Daily Budget Reset",
    text: "Cumulative spend is tracked against the ledger day computed from the ledger timestamp. A new day resets the counter",
    visual: "budget",
  },
];

const DOCS = [
  {
    title: "Security Model and Threat Surface",
    text: "Authentication path, the checks inside __check_auth, error codes, and the limits of the trust model",
    href: "/security",
    external: false,
  },
  {
    title: "Reproducing the Testnet Deployment",
    text: "Generate throwaway Testnet keys, deploy the contract, and run the demo against your own deployment",
    href: githubReadme,
    external: true,
  },
  {
    title: "Running the Enforce-Mode Demo Script",
    text: "Runs three enforced RPC rejections and one confirmed transfer against current Testnet state",
    href: githubDemo,
    external: true,
  },
];

export default async function HomePage() {
  const deployment = loadDeployment();
  const policy = await readPolicy(deployment);
  const snapshot = policy.ok ? policy.snapshot : null;
  const token = deployment.token;
  const decimals = token.decimals;

  const fmt = (units: bigint) => formatAmount(units, decimals, token.code);
  const perTxCap = snapshot ? snapshot.perTxCap : BigInt(deployment.policy.perTxCap);
  const dailyCap = snapshot ? snapshot.dailyCap : BigInt(deployment.policy.dailyCap);
  const spentToday = snapshot ? snapshot.spent : 0n;
  const remaining = dailyCap > spentToday ? dailyCap - spentToday : 0n;
  const ledger = policy.ok ? policy.ledger : null;
  const contractUrl =
    deployment.explorer.contract ?? `${deployment.explorerBaseUrl}/contract/${deployment.contractId}`;

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-inner">
          <h1 id="hero-title" className="hero-title" style={heroDelay(0)}>
            Bounded AI wallets enforced at the account layer
          </h1>
          <p className="hero-sub" style={heroDelay(90)}>
            Every transaction submitted by a delegated agent passes through Soroban <code>__check_auth</code> before
            funds move
          </p>
          <p className="hero-anchor" style={heroDelay(170)}>
            Per-tx caps, daily spend limits, and allowlists run on chain with zero off-chain relayers
          </p>
          <div className="hero-bars" aria-hidden="true">
            {HERO_BARS.map((variant, index) => (
              <span
                key={index}
                className={`h-bar v${variant}`}
                style={{ ["--i" as string]: String(index) }}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="section origin" id="what-is-peculium" aria-labelledby="origin-heading">
        <div className="container">
          <div className="origin-grid">
            <h2 id="origin-heading" className="display-2 reveal" data-reveal>
              Every agent transfer passes the same on-chain checks
            </h2>
            <div className="origin-copy reveal" data-reveal style={stagger(1)}>
              <p className="mono-label">what is peculium</p>
              <p className="origin-text">
                Peculium is a Soroban contract account that delegates a scoped agent key without handing over the
                treasury. The owner sets caps and allowlists in contract storage, and <code>__check_auth</code>{" "}
                validates every invocation before funds move.
              </p>
            </div>
          </div>
          <ThreatSwitch />
        </div>
      </section>

      <section className="section threats" id="threats" aria-labelledby="threats-heading">
        <div className="container">
          <div className="threats-stage">
            <div className="threat-chips" aria-hidden="true">
              {THREAT_CHIPS.map((chip) => (
                <span key={chip.label} className={`threat-chip ${chip.className}`}>
                  {chip.label}
                </span>
              ))}
            </div>
            <div className="threats-center reveal" data-reveal>
              <p className="mono-label">the exposure</p>
              <h2 id="threats-heading" className="display-2 threats-title">
                <span className="threats-line-one">Autonomous agents need spending authority</span>
                <span className="threats-line-two">Unscoped keys expose the entire treasury</span>
              </h2>
            </div>
          </div>

          <div className="outcome-grid">
            <article className="outcome-card reveal" data-reveal style={stagger(0)}>
              <p className="mono-label">Hard ceiling</p>
              <h3 className="outcome-title">Per-Tx Cap</h3>
              <p className="outcome-text">Blocks any single transfer above the on-chain ceiling before the token contract is called</p>
              <div className="outcome-meter" aria-hidden="true">
                <span style={{ width: "62%" }} />
              </div>
            </article>
            <article className="outcome-card reveal" data-reveal style={stagger(1)}>
              <p className="mono-label">Ledger day</p>
              <h3 className="outcome-title">Daily Spend Limit</h3>
              <p className="outcome-text">Tracks cumulative rolling spend per ledger day and rejects any call that crosses the daily cap</p>
              <div className="outcome-meter" aria-hidden="true">
                <span style={{ width: "38%" }} />
              </div>
            </article>
            <article className="outcome-card reveal" data-reveal style={stagger(2)}>
              <p className="mono-label">Exact match</p>
              <h3 className="outcome-title">Allowlist Gate</h3>
              <p className="outcome-text">Rejects unknown tokens, unapproved merchants, and functions other than transfer</p>
              <div className="outcome-meter" aria-hidden="true">
                <span style={{ width: "76%" }} />
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section live-policy" id="policy" aria-labelledby="policy-heading">
        <div className="container">
          <div className="center-head reveal" data-reveal>
            <p className="mono-label">live policy state</p>
            <h2 id="policy-heading" className="display-2 center-title">
              Enforce policy before execution
            </h2>
            <p className="center-sub">
              Every value below is read from Stellar Testnet RPC at request time. No cache sits between this page and
              contract storage.
            </p>
          </div>

          <div className="live-card reveal" data-reveal>
            {!policy.ok ? (
              <p className="live-error" role="status">
                <strong>Live RPC read failed.</strong> <code>{policy.error}</code>
              </p>
            ) : null}

            <div className="live-card-top">
              <div className="live-contract-block">
                <p className="mono-label">Contract account</p>
                <code className="live-contract">{deployment.contractId}</code>
              </div>
              <div className="live-ledger-block">
                <p className="mono-label">Current Testnet ledger</p>
                <div className="live-ledger-row">
                  <code className="live-ledger">{ledger ?? "unavailable"}</code>
                  <RefreshStateButton />
                </div>
              </div>
            </div>

            <dl className="live-grid">
              <div className="live-item live-item-wide">
                <dt>Owner</dt>
                <dd>
                  <code>{deployment.accounts.owner}</code>
                  <CopyButton value={deployment.accounts.owner} label="Copy" />
                </dd>
              </div>
              <div className="live-item live-item-wide">
                <dt>Agent signer</dt>
                <dd>
                  <code>{snapshot?.agent ?? "Unavailable"}</code>
                  {snapshot?.agent ? <CopyButton value={snapshot.agent} label="Copy" /> : null}
                </dd>
              </div>
              <div className="live-item">
                <dt>Per-tx cap</dt>
                <dd className="live-big">{fmt(perTxCap)}</dd>
              </div>
              <div className="live-item">
                <dt>Daily cap</dt>
                <dd className="live-big">{fmt(dailyCap)}</dd>
              </div>
              <div className="live-item">
                <dt>Wallet balance</dt>
                <dd className="live-big">{snapshot ? fmt(snapshot.walletBalance) : "Unavailable"}</dd>
              </div>
              <div className="live-item">
                <dt>merchant_ok balance</dt>
                <dd className="live-big">{snapshot ? fmt(snapshot.merchantOkBalance) : "Unavailable"}</dd>
              </div>
              <div className="live-item">
                <dt>merchant_bad balance</dt>
                <dd className="live-big">{snapshot ? fmt(snapshot.merchantBadBalance) : "Unavailable"}</dd>
              </div>
              <div className="live-item">
                <dt>Function allowed</dt>
                <dd>
                  <span className="live-badge">transfer</span>
                </dd>
              </div>
              <div className="live-item">
                <dt>Token allowlist</dt>
                <dd>
                  <span className="live-badge">{token.code}</span>
                  <code className="live-inline-code">{token.contractId}</code>
                </dd>
              </div>
              <div className="live-item">
                <dt>Merchant allowlist</dt>
                <dd>
                  <span className="live-badge">merchant_ok</span>
                  <code className="live-inline-code">{deployment.policy.allowlistedMerchant}</code>
                </dd>
              </div>
              <div className="live-item live-item-wide budget-item">
                <dt>
                  Daily spend used {snapshot ? `on ledger day ${snapshot.day}` : "today"}
                </dt>
                <dd>
                  <div className="budget-top">
                    <span className="live-big">{fmt(spentToday)}</span>
                    <span className="budget-of">of {fmt(dailyCap)}</span>
                    <span className="budget-pct">{percent(spentToday, dailyCap)}% used</span>
                  </div>
                  <div
                    className="budget-track"
                    role="progressbar"
                    aria-label="Daily spend against the daily cap"
                    aria-valuemin={0}
                    aria-valuemax={Number(dailyCap)}
                    aria-valuenow={Number(spentToday)}
                  >
                    <div className="budget-fill" style={{ width: meterWidth(spentToday, dailyCap) }} />
                  </div>
                  <div className="budget-legend">
                    <span>Remaining {fmt(remaining)}</span>
                    <span>Resets when the ledger day changes</span>
                  </div>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="section architecture" id="architecture" aria-labelledby="architecture-heading">
        <div className="container">
          <div className="pill-strip" aria-hidden="true">
            {["PUSD", "transfer", "merchant_ok", "per_tx_cap", "daily_cap"].map((label) => (
              <span key={label} className="pill-tag">
                {label}
              </span>
            ))}
          </div>

          <div className="center-head reveal" data-reveal>
            <p className="mono-label">policy engine</p>
            <h2 id="architecture-heading" className="display-2 center-title">
              Restrict what agents can sign, send, and invoke
            </h2>
            <p className="center-sub">
              Three checks run inside the account contract before any token call can settle.
            </p>
          </div>

          <div className="feature-grid">
            {FEATURES.map((feature, index) => (
              <article
                key={feature.title}
                className="feature-card reveal"
                data-reveal
                style={stagger(index)}
              >
                <div className={`feature-visual feature-visual-${feature.visual}`} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
                <p className="mono-label">{feature.label}</p>
                <h3 className="feature-title">{feature.title}</h3>
                <p className="feature-text">{feature.text}</p>
              </article>
            ))}
          </div>

          <div className="split">
            <div className="split-copy reveal" data-reveal>
              <p className="mono-label">inspect the path</p>
              <h2 className="display-2 split-title">Verify every rule against live Testnet</h2>
              <p className="split-text">
                The contract account evaluates each gate in a fixed order. Select a gate to read the exact check and
                the error code returned when that check fails.
              </p>
              <Link href="/security" className="text-link">
                Read the security model
              </Link>
            </div>
            <PolicyFlow />
          </div>
        </div>
      </section>

      <section className="section metrics" id="metrics" aria-labelledby="metrics-heading">
        <div className="container">
          <h2 id="metrics-heading" className="display-2 metrics-title reveal" data-reveal>
            Deterministic guardrails on Stellar
          </h2>
          <div className="stats-row">
            <StatCounter value="12" unit="tests" caption="Rust unit tests passing with zero warnings" index={0} />
            <StatCounter
              value={formatUnits(perTxCap, decimals)}
              unit={token.code}
              caption="Maximum single transfer ceiling"
              index={1}
            />
            <StatCounter
              value={formatUnits(dailyCap, decimals)}
              unit={token.code}
              caption="Maximum daily spend limit"
              index={2}
            />
            <StatCounter value="3" unit="checks" caption="Enforced rejections verified on Testnet" index={3} />
            <StatCounter
              value="100"
              unit="%"
              caption="Policy logic inside Soroban __check_auth"
              index={4}
            />
          </div>
        </div>
      </section>

      <section className="section ledger-section" id="transactions" aria-labelledby="ledger-heading">
        <div className="container">
          <span id="proofs" className="anchor-offset" aria-hidden="true" />
          <div className="ledger-head reveal" data-reveal>
            <div>
              <p className="mono-label">verification ledger</p>
              <h2 id="ledger-heading" className="display-2">
                Verified Testnet activity
              </h2>
            </div>
            <p className="ledger-sub">Live confirmed transfers alongside enforced simulation rejections</p>
          </div>
          <VerificationLedger transfers={deployment.demoTransfers} tokenCode={token.code} decimals={decimals} />
        </div>
      </section>

      <section className="section docs-section" id="docs" aria-labelledby="docs-heading">
        <div className="container">
          <div className="docs-head reveal" data-reveal>
            <h2 id="docs-heading" className="display-2 docs-title">
              Technical documentation
            </h2>
            <a className="btn btn-light" href={githubRepo} target="_blank" rel="noopener noreferrer">
              View all
            </a>
          </div>

          <div className="docs-grid">
            {DOCS.map((doc, index) => {
              const body = (
                <>
                  <div className={`doc-visual doc-visual-${index + 1}`} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <p className="doc-tag">Peculium Docs</p>
                  <h3 className="doc-title">{doc.title}</h3>
                  <p className="doc-text">{doc.text}</p>
                  <span className="doc-cta">Read document</span>
                </>
              );
              const style = stagger(index);
              return doc.external ? (
                <a
                  key={doc.title}
                  href={doc.href}
                  className="doc-card reveal"
                  data-reveal
                  style={style}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {body}
                </a>
              ) : (
                <Link key={doc.title} href={doc.href} className="doc-card reveal" data-reveal style={style}>
                  {body}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="cta-section" aria-labelledby="cta-heading">
        <div className="container cta-inner">
          <p className="mono-label cta-eyebrow reveal" data-reveal>
            verify it
          </p>
          <h2 id="cta-heading" className="cta-title reveal" data-reveal>
            Beyond trust, enforcement
          </h2>
          <div className="cta-actions reveal" data-reveal>
            <Link href="/security" className="btn btn-outline-light">
              View security model
            </Link>
            <a className="btn btn-light" href={githubRepo} target="_blank" rel="noopener noreferrer">
              Open GitHub repo
            </a>
          </div>
          <p className="cta-contract reveal" data-reveal>
            <a href={contractUrl} target="_blank" rel="noopener noreferrer">
              Contract {deployment.contractId}
            </a>
          </p>
        </div>
      </section>
    </>
  );
}
