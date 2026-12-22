import type { Metadata } from "next";
import Link from "next/link";
import { ERROR_TABLE } from "@/lib/proofs";
import { securityMeta, siteName } from "@/lib/site";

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
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Peculium - delegated agent policy wallet on Stellar Testnet",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: securityMeta.openGraphTitle,
    description: securityMeta.description,
    images: ["/opengraph-image"],
  },
};

export default function SecurityPage() {
  return (
    <article className="prose">
      <h1 className="page-title">Security model</h1>
      <p className="page-lede">
        What the contract checks inside <code>__check_auth</code>, which errors it returns, and what the
        owner still has to trust.
      </p>

      <h2>Authentication path</h2>
      <ol>
        <li>
          The wallet is a contract address with no signing key of its own. It implements{" "}
          <code>CustomAccountInterface</code>, so the host calls its <code>__check_auth</code> whenever the
          wallet&apos;s address is asked to authorize a call.
        </li>
        <li>
          The transaction attaches CAP-71 delegated-signer credentials (
          <code>AddressWithDelegates</code>). <code>__check_auth</code> reads them with{" "}
          <code>get_delegated_signers()</code> and requires exactly one delegate: the agent address stored by
          the owner. Missing, extra, or different delegates return <code>Unauthorized</code>. With no agent
          stored (never set or revoked) it returns <code>AgentRevoked</code>.
        </li>
        <li>
          After the policy checks pass and the daily spend is committed, <code>delegate_auth(agent)</code>{" "}
          forwards the authorization to the agent. For a G-address the host verifies the agent&apos;s ed25519
          signature over the address-bound authorization payload; for a contract agent the host calls that
          contract&apos;s own <code>__check_auth</code>. A failed check reverts the whole invocation, including
          the spend write.
        </li>
        <li>
          <code>set_agent</code> rejects self-delegation (the wallet as its own agent) and any candidate
          whose <code>agent()</code> chain leads back to this wallet, which catches mutual delegation A to B
          to A. The chain walk is bounded at 8 hops, fails closed, and only probes addresses whose{" "}
          <code>executable()</code> is a contract; probing a plain account from guest WASM would trap the
          host call instead of returning a recoverable error.
        </li>
      </ol>

      <h2>Policy checks in __check_auth</h2>
      <p>Every authorization context must pass all of these checks; the first failure returns its error.</p>
      <ul>
        <li>
          The context must be a contract call to a function named <code>transfer</code> with exactly three
          arguments. <code>approve</code>, <code>transfer_from</code>, contract creation contexts, and
          anything else return <code>FunctionNotAllowed</code>.
        </li>
        <li>
          <code>from</code> must equal the wallet address (otherwise <code>Unauthorized</code>), the amount
          must be a non-negative <code>i128</code> (otherwise <code>FunctionNotAllowed</code>), and the
          recipient must decode as a plain address, so muxed destinations can never match the allowlist (
          <code>MerchantNotAllowed</code>).
        </li>
        <li>
          The target contract must be an allowlisted token (<code>TokenNotAllowed</code>) and the pair
          (token, recipient) must be allowlisted (<code>MerchantNotAllowed</code>). Both lookups are exact;
          there is no wildcard.
        </li>
        <li>
          Amounts are summed across all contexts of the authorization entry with checked arithmetic. The sum
          must stay within <code>per_tx_cap</code> (<code>ExceedsPerTxCap</code>), and today&apos;s cumulative
          spend plus the sum must stay within <code>daily_cap</code> (<code>ExceedsDailyCap</code>).
        </li>
        <li>
          The spend day is <code>ledger timestamp / 86,400</code>. No caller-supplied timestamp is read; when
          the ledger crosses into a new day the stored counter resets. The new spend record is written before{" "}
          <code>delegate_auth</code> so a re-entrant agent cannot observe a stale daily counter.
        </li>
        <li>
          Owner functions (<code>set_agent</code>, <code>revoke_agent</code>, <code>set_caps</code>,{" "}
          <code>allow_merchant</code>, <code>revoke_merchant</code>) authorize the stored owner address with{" "}
          <code>require_auth()</code>. The owner is stored once in <code>__constructor</code> and there is no
          setter for it.
        </li>
      </ul>

      <h2>Error codes</h2>
      <p>
        Codes are explicit and stable. The host masks <code>__check_auth</code> failures as{" "}
        <code>Error(Auth, InvalidAction)</code> at the call site; the wallet&apos;s own code is preserved in
        the diagnostic event topics, as the dashboard&apos;s blocked attack panel shows.
      </p>
      <div className="table-wrap">
        <table>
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

      <h2>Limits and trust assumptions</h2>
      <ul>
        <li>
          The owner is fully trusted. They choose the agent, the caps, and the allowlist, and can change all
          three at any time; a compromised owner key controls the wallet.
        </li>
        <li>
          Policy is bound to the ledger clock. Day boundaries follow the timestamp validators agree on, not
          wall-clock time in a client.
        </li>
        <li>
          The per-transaction cap applies to the sum of contexts in one authorization entry. The daily
          counter accumulates per successful call and is rolled back with a reverted transaction.
        </li>
        <li>
          Allowlisted tokens are trusted to implement a SEP-41 style <code>transfer(from, to, amount)</code>
          and to call <code>from.require_auth()</code> for the wallet. A token that does not request the
          wallet&apos;s authorization never reaches <code>__check_auth</code>. The allowlist entry is the
          owner&apos;s trust decision.
        </li>
        <li>
          G-address merchants and the agent need a trustline for the token before a Stellar Asset Contract
          can credit or hold it. A missing trustline makes the token revert; it is not a policy bypass.
        </li>
        <li>
          The deployed contract is not upgradeable. Changing rules means deploying a new contract and moving
          funds with owner and agent authorization.
        </li>
      </ul>

      <h2>Verify it yourself</h2>
      <p>
        The repository contains the contract, 12 host unit tests, and the Testnet proof runner. All three
        commands below are warning-free and use no committed secrets.
      </p>
      <pre className="cmd">
        <code>{"cargo test\nstellar contract build\nnpm run demo"}</code>
      </pre>
      <p className="link-row">
        <Link href="/">Back to the dashboard</Link>
        <Link href="/#blocked-attacks">Blocked attack proofs</Link>
        <Link href="/#transactions">Verified transactions</Link>
        <a href="/llms.txt">llms.txt</a>
      </p>
    </article>
  );
}
