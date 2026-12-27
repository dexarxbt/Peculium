import type { Metadata } from "next";
import Link from "next/link";
import { ERROR_TABLE } from "@/lib/proofs";
import { githubReadme, securityMeta, siteName } from "@/lib/site";

const ogAlt = "Peculium octagonal P mark beside the headline Bounded AI wallets enforced at the account layer";

export const metadata: Metadata = {
  title: securityMeta.title,
  description: securityMeta.description,
  alternates: { canonical: "/security" },
  openGraph: {
    type: "website",
    siteName,
    locale: "en_US",
    url: "/security",
    title: securityMeta.openGraphTitle,
    description: securityMeta.description,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: ogAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: securityMeta.openGraphTitle,
    description: securityMeta.description,
    images: ["/og-image.png"],
  },
};

export default function SecurityPage() {
  return (
    <div className="security-page">
      <section className="security-hero">
        <div className="container">
          <p className="mono-label">protocol guarantees</p>
          <h1 className="security-title">Security model</h1>
          <p className="security-lede">
            What the contract checks inside <code>__check_auth</code>, which errors it returns, and what the owner
            still has to trust
          </p>
        </div>
      </section>

      <div className="container security-body">
        <section className="security-section reveal" data-reveal aria-labelledby="auth-heading">
          <p className="mono-label">authorization</p>
          <h2 id="auth-heading" className="security-heading">
            Authentication path
          </h2>
          <p className="security-text">
            Peculium uses native CAP-71 delegated signers (<code>AddressWithDelegates</code> and{" "}
            <code>__check_auth</code> delegation) on Stellar Protocol 27. The host verifies delegated agent signatures
            in a single authorization flow without extra proxy contracts or double simulations.
          </p>
          <ol className="security-list">
            <li>
              The wallet is a contract address with no signing key of its own. It implements{" "}
              <code>CustomAccountInterface</code>, so the host calls its <code>__check_auth</code> whenever the wallet
              address is asked to authorize a call.
            </li>
            <li>
              The transaction attaches CAP-71 delegated signer credentials using{" "}
              <code>AddressWithDelegates</code>. <code>__check_auth</code> reads them with{" "}
              <code>get_delegated_signers()</code> and requires exactly one delegate: the agent address stored by the
              owner. Missing, extra, or different delegates return <code>Unauthorized</code>. With no agent stored,
              either before the first set_agent call or after revocation, it returns <code>AgentRevoked</code>.
            </li>
            <li>
              After the policy checks pass and the daily spend is committed, <code>delegate_auth(agent)</code> forwards
              the authorization to the agent. For a G-address the host verifies the agent ed25519 signature over the
              address-bound authorization payload. For a contract agent the host calls that contract own{" "}
              <code>__check_auth</code>. A failed check reverts the whole invocation, including the spend write.
            </li>
            <li>
              <code>set_agent</code> rejects self-delegation, where the wallet is its own agent, and any candidate
              whose <code>agent()</code> chain leads back to this wallet, which catches mutual delegation between two
              wallets. The chain walk is bounded at 8 hops, fails closed, and only probes addresses whose{" "}
              <code>executable()</code> reports a contract. Probing a plain account from guest WASM traps the host
              call instead of returning a recoverable error.
            </li>
          </ol>
        </section>

        <section className="security-section reveal" data-reveal aria-labelledby="checks-heading">
          <p className="mono-label">policy checks</p>
          <h2 id="checks-heading" className="security-heading">
            Policy checks in __check_auth
          </h2>
          <p className="security-text">
            Every authorization context must pass all of these checks. The first failure returns its error code.
          </p>
          <ul className="security-list">
            <li>
              The context must be a contract call to a function named <code>transfer</code> with exactly three
              arguments. <code>approve</code>, <code>transfer_from</code>, contract creation contexts, and every other
              function return <code>FunctionNotAllowed</code>.
            </li>
            <li>
              <code>from</code> must equal the wallet address, otherwise the call returns <code>Unauthorized</code>.
              The amount must be a non-negative <code>i128</code>, otherwise <code>FunctionNotAllowed</code>. The
              recipient must decode as a plain address, so muxed destinations never match the allowlist and return{" "}
              <code>MerchantNotAllowed</code>.
            </li>
            <li>
              The target contract must be an allowlisted token, otherwise <code>TokenNotAllowed</code>, and the token
              and recipient pair must be allowlisted, otherwise <code>MerchantNotAllowed</code>. Both lookups are
              exact and there is no wildcard.
            </li>
            <li>
              Amounts are summed across all contexts of the authorization entry with checked arithmetic. The sum must
              stay within <code>per_tx_cap</code>, otherwise <code>ExceedsPerTxCap</code>, and today cumulative spend
              plus the sum must stay within <code>daily_cap</code>, otherwise <code>ExceedsDailyCap</code>.
            </li>
            <li>
              The spend day is the ledger timestamp divided by 86,400. No caller-supplied timestamp is read. When the
              ledger crosses into a new day the stored counter resets. The new spend record is written before{" "}
              <code>delegate_auth</code> so a re-entrant agent cannot observe a stale daily counter.
            </li>
            <li>
              Owner functions (<code>set_agent</code>, <code>revoke_agent</code>, <code>set_caps</code>,{" "}
              <code>allow_merchant</code>, <code>revoke_merchant</code>) authorize the stored owner address with{" "}
              <code>require_auth()</code>. The owner is stored once in <code>__constructor</code> and there is no
              setter for it.
            </li>
          </ul>
        </section>

        <section className="security-section reveal" data-reveal aria-labelledby="errors-heading">
          <p className="mono-label">error surface</p>
          <h2 id="errors-heading" className="security-heading">
            Error codes
          </h2>
          <p className="security-text">
            Codes are explicit and stable. The host masks <code>__check_auth</code> failures as{" "}
            <code>Error(Auth, InvalidAction)</code> at the call site. The wallet own code is preserved in the
            diagnostic event topics, as the verification ledger shows.
          </p>
          <div className="error-table-wrap">
            <table className="error-table">
              <caption className="sr-only">Peculium contract error codes and when each is returned</caption>
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Variant</th>
                  <th scope="col">Rejected when</th>
                </tr>
              </thead>
              <tbody>
                {ERROR_TABLE.map((row) => (
                  <tr key={row.code}>
                    <td className="num">{row.code}</td>
                    <td>
                      <code>{row.variant}</code>
                    </td>
                    <td>{row.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="security-section reveal" data-reveal aria-labelledby="limits-heading">
          <p className="mono-label">trust boundary</p>
          <h2 id="limits-heading" className="security-heading">
            Limits and trust assumptions
          </h2>
          <ul className="security-list">
            <li>
              The owner is fully trusted. The owner chooses the agent, the caps, and the allowlist, and can change all
              three at any time. A compromised owner key controls the wallet.
            </li>
            <li>
              Policy is bound to the ledger clock. Day boundaries follow the timestamp validators agree on, not
              wall-clock time in a client.
            </li>
            <li>
              The per-transaction cap applies to the sum of contexts in one authorization entry. The daily counter
              accumulates per successful call and is rolled back with a reverted transaction.
            </li>
            <li>
              The daily spend counter resets on the fixed ledger-day boundary (ledger timestamp divided by 86,400).
              Spending <code>100 PUSD</code> immediately before rollover and <code>100 PUSD</code> immediately after
              can move <code>200 PUSD</code> across the boundary. This is a deliberate storage and transaction-footprint
              tradeoff versus a rolling 24-hour ring buffer; lower the daily cap or add off-chain alerting if that burst
              window matters.
            </li>
            <li>
              Allowlisted tokens are trusted to implement a SEP-41 style <code>transfer(from, to, amount)</code> and to
              call <code>from.require_auth()</code> for the wallet. A token that does not request the wallet
              authorization never reaches <code>__check_auth</code>. The allowlist entry is the owner trust decision.
            </li>
            <li>
              G-address merchants and the agent need a trustline for the token before a Stellar Asset Contract can
              credit or hold it. A missing trustline makes the token revert. It is not a policy bypass.
            </li>
            <li>
              The deployed contract is not upgradeable. Changing rules means deploying a new contract and moving funds
              with owner and agent authorization.
            </li>
          </ul>
        </section>

        <section className="security-section reveal" data-reveal aria-labelledby="verify-heading">
          <p className="mono-label">reproduce</p>
          <h2 id="verify-heading" className="security-heading">
            Verify it yourself
          </h2>
          <p className="security-text">
            The repository contains the contract, 12 host unit tests, and the Testnet proof runner. All three commands
            below are warning free and use no committed secrets.
          </p>
          <pre className="cmd">
            <code>{"cargo test\nstellar contract build\nnpm run demo"}</code>
          </pre>
          <div className="security-links">
            <Link href="/" className="text-link">
              Back to dashboard
            </Link>
            <Link href="/#transactions" className="text-link">
              Verification ledger
            </Link>
            <a href={githubReadme} className="text-link" target="_blank" rel="noopener noreferrer">
              Deployment guide
            </a>
            <a href="/llms.txt" className="text-link">
              llms.txt
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
