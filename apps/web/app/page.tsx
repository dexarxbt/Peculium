import type { Metadata } from "next";
import Link from "next/link";
import { readPolicy } from "@/lib/chain";
import { loadDeployment, transactionRows } from "@/lib/deployments";
import { formatAmount, meterWidth, percent, shortHash } from "@/lib/format";
import { BLOCKED_PROOFS } from "@/lib/proofs";
import { homeMeta, siteName } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: homeMeta.title },
  description: homeMeta.description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName,
    locale: "en_US",
    url: "/",
    title: homeMeta.openGraphTitle,
    description: homeMeta.description,
  },
  twitter: {
    card: "summary_large_image",
    title: homeMeta.openGraphTitle,
    description: homeMeta.description,
  },
};

export default async function HomePage() {
  const deployment = loadDeployment();
  const policy = await readPolicy(deployment);
  const snapshot = policy.ok ? policy.snapshot : null;
  const rows = transactionRows(deployment);
  const token = deployment.token;

  const fmt = (units: bigint) => formatAmount(units, token.decimals, token.code);
  const perTxCap = snapshot ? snapshot.perTxCap : BigInt(deployment.policy.perTxCap);
  const dailyCap = snapshot ? snapshot.dailyCap : BigInt(deployment.policy.dailyCap);
  const contractUrl =
    deployment.explorer.contract ?? `${deployment.explorerBaseUrl}/contract/${deployment.contractId}`;

  return (
    <>
      <h1 className="page-title">Peculium Testnet dashboard</h1>
      <p className="page-lede">
        Read directly from the Stellar Testnet RPC and <code>deployments/testnet.json</code>. No wallet
        connection and no indexer sit between this page and the contract.
      </p>

      <section id="policy" aria-labelledby="policy-heading">
        <div className="section-head">
          <span className="section-index">01</span>
          <h2 id="policy-heading">Live policy state</h2>
          {policy.ok ? (
            <span className="section-meta">RPC read at ledger {policy.ledger}</span>
          ) : (
            <span className="section-meta">RPC read failed</span>
          )}
        </div>

        {!policy.ok && (
          <p className="notice" role="status">
            <strong>Live RPC read failed.</strong> <code>{policy.error}</code>. Caps and balances fall back to
            deployment metadata or show as unavailable.
          </p>
        )}

        <dl className="kv-grid">
          <div>
            <dt>Owner</dt>
            <dd>
              <code>{deployment.accounts.owner}</code>
            </dd>
          </div>
          <div>
            <dt>Agent signer (delegated address)</dt>
            <dd>
              {snapshot ? (
                snapshot.agent ? (
                  <code>{snapshot.agent}</code>
                ) : (
                  "Not set"
                )
              ) : (
                "Unavailable"
              )}
            </dd>
          </div>
          <div>
            <dt>Token</dt>
            <dd>
              <code>{token.code}</code> SAC <code>{token.contractId}</code>
            </dd>
          </div>
          <div>
            <dt>Allowlisted merchant (merchant_ok)</dt>
            <dd>
              <code>{deployment.policy.allowlistedMerchant}</code>
            </dd>
          </div>
          <div>
            <dt>Per-tx cap</dt>
            <dd className="num">{fmt(perTxCap)}</dd>
          </div>
          <div>
            <dt>Daily cap</dt>
            <dd className="num">{fmt(dailyCap)}</dd>
          </div>
          <div>
            <dt>Wallet balance</dt>
            <dd className="num">{snapshot ? fmt(snapshot.walletBalance) : "Unavailable"}</dd>
          </div>
          <div>
            <dt>merchant_ok balance</dt>
            <dd className="num">{snapshot ? fmt(snapshot.merchantOkBalance) : "Unavailable"}</dd>
          </div>
          <div>
            <dt>merchant_bad balance</dt>
            <dd className="num">{snapshot ? fmt(snapshot.merchantBadBalance) : "Unavailable"}</dd>
          </div>
        </dl>

        {snapshot && (
          <div className="budget">
            <div className="budget-head">
              <h3>Daily budget</h3>
              <p className="budget-numbers num">
                {fmt(snapshot.spent)} / {fmt(snapshot.dailyCap)}{" "}
                <span className="muted">({percent(snapshot.spent, snapshot.dailyCap)}%)</span>
              </p>
            </div>
            <div
              className="meter"
              role="progressbar"
              aria-label="Daily spend against the daily cap"
              aria-valuemin={0}
              aria-valuemax={Number(snapshot.dailyCap)}
              aria-valuenow={Number(snapshot.spent)}
            >
              <div className="meter-fill" style={{ width: meterWidth(snapshot.spent, snapshot.dailyCap) }} />
            </div>
            <p className="budget-foot">
              Ledger day {snapshot.day.toString()} | day = ledger timestamp / 86,400 | resets when the ledger
              day changes
            </p>
          </div>
        )}
      </section>

      <section id="transactions" aria-labelledby="transactions-heading">
        <div className="section-head">
          <span className="section-index">02</span>
          <h2 id="transactions-heading">Verified transactions</h2>
          <span className="section-meta">{rows.length} submitted on Testnet</span>
        </div>
        <p className="section-note">
          Every row is a transaction that was submitted on Stellar Testnet. Links open the transaction on
          Stellar Expert. Rows tagged LIVE are the 2 PUSD demo transfers; the others are deployment and setup
          steps.
        </p>
        <div className="table-wrap">
          <table>
            <caption className="sr-only">
              Submitted Stellar Testnet transactions for Peculium with links to Stellar Expert
            </caption>
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col" className="detail-col">
                  Detail
                </th>
                <th scope="col">Transaction</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.hash}>
                  <td className="tx-step">
                    {row.kind === "transfer" && <span className="tx-tag">Live</span>}
                    {row.step}
                  </td>
                  <td className="tx-detail detail-col">{row.detail}</td>
                  <td>
                    <a href={row.url} target="_blank" rel="noopener noreferrer">
                      <code>{shortHash(row.hash)}</code>
                      <span className="sr-only"> full hash {row.hash} on Stellar Expert (opens in new tab)</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="blocked-attacks" aria-labelledby="blocked-heading">
        <div className="section-head">
          <span className="section-index">03</span>
          <h2 id="blocked-heading">Blocked attack proofs</h2>
          <span className="section-meta">captured from npm run demo</span>
        </div>
        <p className="callout">
          RPC Simulation Rejections (enforce mode) — not submitted on-chain.
        </p>
        <p className="section-note">
          Each attempt below was run against current Testnet state with <code>simulateTransaction</code> in
          enforce mode, so the host executed the token contract and the wallet&apos;s <code>__check_auth</code>{" "}
          and rejected the call. No transaction hash exists for these three attempts and no state changed.
          The RPC masks custom-account failures as <code>Error(Auth, InvalidAction)</code> at the call
          boundary; the wallet&apos;s typed error code appears in the diagnostic events below.
        </p>
        <div className="proof-list">
          {BLOCKED_PROOFS.map((proof) => (
            <article key={proof.id} id={proof.id} className="proof">
              <h3>
                {proof.variant} (#{proof.code})
              </h3>
              <p className="proof-attempt">
                <span className="proof-label">Attempt</span> {proof.attempt}
              </p>
              <p className="proof-row">
                <span className="proof-label">Raw RPC host error</span>{" "}
                <code>{proof.rawHostError}</code>
              </p>
              <p className="proof-row">
                <span className="proof-label">Diagnostic events from simulation</span>
              </p>
              <pre className="diag">
                <code>{proof.diagnostics.join("\n")}</code>
              </pre>
              <p className="verdict">
                <strong>{proof.variant}</strong>
                <span>Error(Contract, #{proof.code})</span>
                <span className="muted">rejected in simulation, not submitted</span>
              </p>
            </article>
          ))}
        </div>
      </section>

      <section id="reproduce" aria-labelledby="reproduce-heading">
        <div className="section-head">
          <span className="section-index">04</span>
          <h2 id="reproduce-heading">Reproduce locally</h2>
        </div>
        <p className="section-note">
          From the repository root, using Node 22.18 or newer (verified on 24.13). Copy{" "}
          <code>.env.example</code> to{" "}
          <code>.env</code> and fill <code>OWNER_SECRET</code> and <code>AGENT_SECRET</code> with the
          throwaway Testnet keys from <code>stellar keys secret owner</code> and{" "}
          <code>stellar keys secret agent</code>.
        </p>
        <pre className="cmd">
          <code>{"cp .env.example .env\nnpm install\nnpm run demo"}</code>
        </pre>
        <p className="section-note">
          The demo submits one live 2 PUSD transfer to the allowlisted merchant, then repeats the three
          rejected attempts above with the same delegated auth entry and prints the raw RPC error and
          diagnostic events.
        </p>
        <p className="link-row">
          <Link href="/security">Security model and error codes</Link>
          <Link href="/#transactions">Verified transactions</Link>
          <a href={contractUrl} target="_blank" rel="noopener noreferrer">
            Contract on Stellar Expert
          </a>
          <a href="/llms.txt">llms.txt</a>
        </p>
      </section>
    </>
  );
}
