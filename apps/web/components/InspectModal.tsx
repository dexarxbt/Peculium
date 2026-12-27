"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { fetchLivePolicy } from "@/app/actions";
import type { ClientPolicyState } from "@/lib/chain";
import { loadDeployment } from "@/lib/deployments";
import { formatAmount, formatUnits, parseUnits, shortHash } from "@/lib/format";
import {
  simulatePolicyCall,
  type PolicySimulationFunction,
  type PolicySimulationResult,
} from "@/lib/simulate";
import {
  connectWallet,
  disconnectWallet,
  getConnectedAddress,
  signAndSubmitContractCall,
} from "@/lib/wallet";
import type { xdr } from "@stellar/stellar-sdk";

type InspectConfig = {
  rpcUrl: string;
  tokenCode: string;
  decimals: number;
};

type Session = {
  perTxCap: bigint;
  dailyCap: bigint;
  spent: bigint;
  day: bigint;
  remaining: bigint;
};

type SimResult = PolicySimulationResult & {
  line: string;
};

type TraceEntry = {
  n: number;
  line: string;
  outcome: "APPROVED" | "REJECTED";
  label: string;
  latencyMs: number;
};

type OwnerTx = {
  state: "idle" | "pending" | "confirmed" | "error";
  message?: string;
  txHash?: string;
  explorerUrl?: string;
};

type Props = {
  onClose: () => void;
  config: InspectConfig;
};

function scaleRatio(spent: bigint, cap: bigint): number {
  if (cap <= 0n || spent <= 0n) return 0;
  if (spent >= cap) return 1;
  return Number((spent * 10_000n) / cap) / 10_000;
}

function truncateAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

function readableRpcError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/timed? ?out|timeout|abort/i.test(raw)) return "Stellar RPC request timed out. Try again in a moment";
  if (/429|rate limit|too many requests/i.test(raw)) return "Stellar RPC rate limit reached. Wait briefly and try again";
  return raw || "Stellar RPC request failed";
}

export function InspectModal({ onClose, config }: Props) {
  const deployment = loadDeployment();
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const timers = useRef<number[]>([]);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [live, setLive] = useState<ClientPolicyState | null>(null);
  const [loadingLive, setLoadingLive] = useState(true);
  const [session, setSession] = useState<Session | null>(null);

  const [recipient, setRecipient] = useState<"ok" | "bad">("ok");
  const [fn, setFn] = useState<PolicySimulationFunction>("transfer");
  const [amountInput, setAmountInput] = useState("2");
  const [simulating, setSimulating] = useState(false);
  const [rpcResult, setRpcResult] = useState<SimResult | null>(null);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [trace, setTrace] = useState<TraceEntry[]>([]);

  const [walletAddress, setWalletAddress] = useState<string | null>(() => getConnectedAddress());
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [pendingOwnerFn, setPendingOwnerFn] = useState<string | null>(null);
  const [ownerTx, setOwnerTx] = useState<OwnerTx>({ state: "idle" });
  const [perTxInput, setPerTxInput] = useState("");
  const [dailyInput, setDailyInput] = useState("");
  const [merchantToken, setMerchantToken] = useState(deployment.token.contractId);
  const [merchantAddress, setMerchantAddress] = useState(deployment.accounts.merchant_ok);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const [ledger, setLedger] = useState<number | null>(null);
  const [ledgerFetch, setLedgerFetch] = useState<{
    state: "idle" | "loading" | "ok" | "error";
    sequence?: number;
    protocol?: string;
    error?: string;
  }>({ state: "idle" });

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const timer = window.setTimeout(onClose, 190);
    timers.current.push(timer);
  }, [onClose]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 40);

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== "Tab" || !cardRef.current) return;
      const nodes = Array.from(
        cardRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((node) => node.offsetParent !== null);
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [requestClose]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchLivePolicy()
      .then((state) => {
        if (cancelled) return;
        setLive(state);
        if (state.ok) {
          const perTxCap = BigInt(state.perTxCap);
          const dailyCap = BigInt(state.dailyCap);
          const spent = BigInt(state.spent);
          setSession({
            perTxCap,
            dailyCap,
            spent,
            day: BigInt(state.day),
            remaining: dailyCap > spent ? dailyCap - spent : 0n,
          });
          setPerTxInput(formatUnits(perTxCap, config.decimals));
          setDailyInput(formatUnits(dailyCap, config.decimals));
          setLedger(state.ledger);
        }
        setLoadingLive(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLive({ ok: false, error: error instanceof Error ? error.message : String(error) });
        setLoadingLive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [config.decimals]);

  async function refreshLiveState() {
    try {
      const state = await fetchLivePolicy();
      setLive(state);
      if (state.ok) {
        const perTxCap = BigInt(state.perTxCap);
        const dailyCap = BigInt(state.dailyCap);
        const spent = BigInt(state.spent);
        setSession({
          perTxCap,
          dailyCap,
          spent,
          day: BigInt(state.day),
          remaining: dailyCap > spent ? dailyCap - spent : 0n,
        });
        setPerTxInput(formatUnits(perTxCap, config.decimals));
        setDailyInput(formatUnits(dailyCap, config.decimals));
        setLedger(state.ledger);
      } else {
        setSession(null);
      }
    } catch (error: unknown) {
      setLive({ ok: false, error: error instanceof Error ? error.message : String(error) });
      setSession(null);
    }
  }

  async function fetchLedger() {
    setLedgerFetch({ state: "loading" });
    try {
      const response = await fetch(config.rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestLedger" }),
      });
      const payload = (await response.json()) as {
        result?: { sequence?: number; protocolVersion?: string | number };
        error?: { message?: string };
      };
      const sequence = payload.result?.sequence;
      if (!response.ok || typeof sequence !== "number") {
        throw new Error(payload.error?.message ?? "RPC did not return a ledger sequence");
      }
      setLedgerFetch({
        state: "ok",
        sequence,
        protocol: payload.result?.protocolVersion !== undefined ? String(payload.result.protocolVersion) : undefined,
      });
      setLedger(sequence);
    } catch (error: unknown) {
      setLedgerFetch({ state: "error", error: error instanceof Error ? error.message : String(error) });
    }
  }

  async function evaluatePolicy() {
    if (!session || !live?.ok || simulating) return;
    const amount = parseUnits(amountInput, config.decimals);
    if (amount === null || amount <= 0n) {
      setRpcResult(null);
      setRpcError(`Enter a positive ${config.tokenCode} amount with up to ${config.decimals} decimals`);
      return;
    }

    const amountText = formatUnits(amount, config.decimals);
    const recipientLabel = recipient === "ok" ? "merchant_ok" : "merchant_bad";
    const recipientAddress =
      recipient === "ok" ? deployment.accounts.merchant_ok : deployment.accounts.merchant_bad;
    const line = `${fn} ${amountText} ${config.tokenCode} to ${recipientLabel}`;

    setSimulating(true);
    setRpcError(null);
    try {
      const simulation = await simulatePolicyCall({
        rpcUrl: config.rpcUrl,
        networkPassphrase: deployment.networkPassphrase,
        contractId: deployment.contractId,
        tokenId: deployment.token.contractId,
        agentAddress: live.agent ?? deployment.accounts.owner,
        sourceAccount: deployment.accounts.owner,
        functionName: fn,
        recipient: recipientAddress,
        amount,
      });
      setRpcResult({ ...simulation, line });
      setTrace((previous) => [
        ...previous,
        {
          n: previous.length + 1,
          line,
          outcome: simulation.outcome,
          label: simulation.outcome === "APPROVED" ? "APPROVED" : simulation.errorName ?? "REJECTED",
          latencyMs: simulation.latencyMs,
        },
      ]);
    } catch (error: unknown) {
      setRpcResult(null);
      setRpcError(readableRpcError(error));
    } finally {
      setSimulating(false);
    }
  }

  const isOwner =
    walletAddress !== null && walletAddress.toUpperCase() === deployment.accounts.owner.toUpperCase();

  async function handleConnect() {
    setWalletBusy(true);
    setWalletError(null);
    try {
      const address = await connectWallet();
      setWalletAddress(address);
    } catch (error: unknown) {
      setWalletError(error instanceof Error ? error.message : "Wallet connection failed");
    } finally {
      setWalletBusy(false);
    }
  }

  async function handleDisconnect() {
    setWalletBusy(true);
    try {
      await disconnectWallet();
    } finally {
      setWalletAddress(null);
      setWalletError(null);
      setOwnerTx({ state: "idle" });
      setConfirmRevoke(false);
      setWalletBusy(false);
    }
  }

  async function submitOwnerCall(
    functionName: string,
    encodeArgs: (stellar: typeof import("@stellar/stellar-sdk")) => xdr.ScVal[],
  ) {
    if (!walletAddress || !isOwner || ownerTx.state === "pending") return;
    setPendingOwnerFn(functionName);
    setOwnerTx({ state: "pending", message: `Confirm ${functionName} in your wallet` });
    try {
      const stellar = await import("@stellar/stellar-sdk");
      const args = encodeArgs(stellar);
      const sent = await signAndSubmitContractCall({
        contractId: deployment.contractId,
        functionName,
        args,
        address: walletAddress,
      });
      setOwnerTx({
        state: "confirmed",
        txHash: sent.txHash,
        explorerUrl: sent.explorerUrl,
        message: `${functionName} confirmed`,
      });
      setConfirmRevoke(false);
      await refreshLiveState();
    } catch (error: unknown) {
      setOwnerTx({ state: "error", message: error instanceof Error ? error.message : "Transaction failed" });
    } finally {
      setPendingOwnerFn(null);
    }
  }

  function handleSetCaps(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner) return;
    const perTx = parseUnits(perTxInput, config.decimals);
    const daily = parseUnits(dailyInput, config.decimals);
    if (perTx === null || daily === null || perTx <= 0n || daily <= 0n || perTx > daily) {
      setOwnerTx({
        state: "error",
        message: "Enter positive caps with the per-tx cap less than or equal to the daily cap",
      });
      return;
    }
    void submitOwnerCall("set_caps", (stellar) => [
      stellar.nativeToScVal(perTx, { type: "i128" }),
      stellar.nativeToScVal(daily, { type: "i128" }),
    ]);
  }

  function handleMerchant(action: "allow_merchant" | "revoke_merchant") {
    if (!isOwner) return;
    const token = merchantToken.trim();
    const merchant = merchantAddress.trim();
    if (!token || !merchant) {
      setOwnerTx({ state: "error", message: "Enter a token contract and a merchant address" });
      return;
    }
    void submitOwnerCall(action, (stellar) => [
      new stellar.Address(token).toScVal(),
      new stellar.Address(merchant).toScVal(),
    ]);
  }

  function handleRevokeAgent() {
    if (!isOwner) return;
    if (!confirmRevoke) {
      setConfirmRevoke(true);
      return;
    }
    void submitOwnerCall("revoke_agent", () => []);
  }

  const decimals = config.decimals;
  const token = config.tokenCode;
  const fmt = (value: bigint) => formatAmount(value, decimals, token);
  const ownerBusy = ownerTx.state === "pending";

  return (
    <div
      className={`modal-root${entered && !closing ? " is-open" : ""}${closing ? " is-closing" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="inspect-modal-title" ref={cardRef}>
        <div className="modal-head">
          <div>
            <p className="mono-label">Testnet policy simulator</p>
            <h2 id="inspect-modal-title" className="modal-title">
              Inspect live state
            </h2>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={requestClose}
            ref={closeRef}
            aria-label="Close live state dialog"
          >
            Close
          </button>
        </div>

        <div className="modal-wallet-row">
          {walletAddress ? (
            <>
              <span className={`wallet-chip${isOwner ? " is-owner" : ""}`}>
                <span className="wallet-dot" aria-hidden="true" />
                <code title={walletAddress}>{truncateAddress(walletAddress)}</code>
                <span className="wallet-role">{isOwner ? "Owner" : "Read-only"}</span>
              </span>
              <button
                type="button"
                className="btn btn-light modal-wallet-button"
                onClick={() => void handleDisconnect()}
                disabled={walletBusy}
              >
                {walletBusy ? "Disconnecting" : "Disconnect"}
              </button>
            </>
          ) : (
            <div className="modal-wallet-actions">
              <button
                type="button"
                className="btn btn-light modal-wallet-button"
                onClick={() => void handleConnect()}
                disabled={walletBusy}
              >
                {walletBusy ? "Connecting" : "Connect Wallet"}
              </button>
              <span className="modal-wallet-note">Optional, read-only mode stays active</span>
            </div>
          )}
        </div>
        {walletError ? (
          <p className="modal-error" role="alert">
            {walletError}
          </p>
        ) : null}

        <div className="modal-live" aria-live="polite">
          {loadingLive ? (
            <p className="modal-loading">Loading live policy state from Testnet RPC</p>
          ) : live && !live.ok ? (
            <p className="modal-error">Live state unavailable. {live.error}</p>
          ) : live && live.ok && session ? (
            <>
              <div className="modal-stat-grid">
                <div>
                  <p className="mono-label">Agent</p>
                  <code title={live.agent ?? undefined}>{live.agent ? shortHash(live.agent) : "Not set"}</code>
                </div>
                <div>
                  <p className="mono-label">Per-tx cap</p>
                  <code>{fmt(session.perTxCap)}</code>
                </div>
                <div>
                  <p className="mono-label">Daily cap</p>
                  <code>{fmt(session.dailyCap)}</code>
                </div>
                <div>
                  <p className="mono-label">Daily spend used</p>
                  <code>{fmt(session.spent)}</code>
                </div>
                <div>
                  <p className="mono-label">Remaining budget</p>
                  <code>{fmt(session.remaining)}</code>
                </div>
                <div>
                  <p className="mono-label">Ledger day</p>
                  <code>{session.day.toString()}</code>
                </div>
              </div>
              <div className="modal-budget" aria-hidden="true">
                <span style={{ transform: `scaleX(${scaleRatio(session.spent, session.dailyCap)})` }} />
              </div>
              <div className="modal-ledger-row">
                <p className="modal-ledger">
                  Current ledger{" "}
                  <code>{ledgerFetch.state === "ok" && ledgerFetch.sequence ? ledgerFetch.sequence : ledger}</code>
                </p>
                <button
                  type="button"
                  className="btn btn-light modal-ledger-button"
                  onClick={fetchLedger}
                  disabled={ledgerFetch.state === "loading"}
                >
                  {ledgerFetch.state === "loading" ? "Fetching ledger" : "Fetch live ledger"}
                </button>
              </div>
              {ledgerFetch.state === "ok" && ledgerFetch.sequence ? (
                <p className="modal-ledger-note">
                  Fetched directly from Stellar Testnet RPC
                  {ledgerFetch.protocol ? `, protocol ${ledgerFetch.protocol}` : ""}
                </p>
              ) : null}
              {ledgerFetch.state === "error" ? (
                <p className="modal-error">Ledger fetch failed. {ledgerFetch.error}</p>
              ) : null}
            </>
          ) : null}
        </div>

        {walletAddress ? (
          <div className="modal-section owner-controls">
            <h3 className="modal-section-title">Owner controls</h3>
            {!isOwner ? (
              <p className="modal-section-note">
                Connected address is read-only. Only the contract owner can mutate policy.
              </p>
            ) : null}

            <form className="owner-form" onSubmit={handleSetCaps}>
              <label className="field">
                <span className="field-label">Per-tx cap ({token})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={perTxInput}
                  onChange={(event) => setPerTxInput(event.target.value)}
                  disabled={!isOwner || ownerBusy}
                  autoComplete="off"
                />
              </label>
              <label className="field">
                <span className="field-label">Daily cap ({token})</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={dailyInput}
                  onChange={(event) => setDailyInput(event.target.value)}
                  disabled={!isOwner || ownerBusy}
                  autoComplete="off"
                />
              </label>
              <div className="owner-actions-row">
                <button
                  type="submit"
                  className="btn btn-dark owner-action-button"
                  disabled={!isOwner || ownerBusy}
                >
                  {ownerBusy && pendingOwnerFn === "set_caps" ? "Submitting" : "Update caps"}
                </button>
              </div>
            </form>

            <p className="owner-subhead">Merchant allowlist</p>
            <div className="owner-form">
              <label className="field">
                <span className="field-label">Token contract</span>
                <input
                  type="text"
                  value={merchantToken}
                  onChange={(event) => setMerchantToken(event.target.value)}
                  disabled={!isOwner || ownerBusy}
                  autoComplete="off"
                />
              </label>
              <label className="field">
                <span className="field-label">Merchant address</span>
                <input
                  type="text"
                  value={merchantAddress}
                  onChange={(event) => setMerchantAddress(event.target.value)}
                  disabled={!isOwner || ownerBusy}
                  autoComplete="off"
                />
              </label>
            </div>
            <div className="owner-actions-row">
              <button
                type="button"
                className="btn btn-dark owner-action-button"
                onClick={() => handleMerchant("allow_merchant")}
                disabled={!isOwner || ownerBusy}
              >
                {ownerBusy && pendingOwnerFn === "allow_merchant" ? "Submitting" : "Allow merchant"}
              </button>
              <button
                type="button"
                className="btn btn-light owner-action-button"
                onClick={() => handleMerchant("revoke_merchant")}
                disabled={!isOwner || ownerBusy}
              >
                {ownerBusy && pendingOwnerFn === "revoke_merchant" ? "Submitting" : "Revoke merchant"}
              </button>
            </div>

            <p className="owner-subhead">Agent signer</p>
            <div className="owner-actions-row">
              {confirmRevoke ? (
                <>
                  <button
                    type="button"
                    className="btn owner-danger owner-action-button"
                    onClick={handleRevokeAgent}
                    disabled={!isOwner || ownerBusy}
                  >
                    {ownerBusy && pendingOwnerFn === "revoke_agent" ? "Submitting" : "Confirm revoke agent"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-light owner-action-button"
                    onClick={() => setConfirmRevoke(false)}
                    disabled={ownerBusy}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-light owner-action-button"
                  onClick={handleRevokeAgent}
                  disabled={!isOwner || ownerBusy}
                >
                  Revoke agent
                </button>
              )}
            </div>

            {ownerTx.state === "pending" && ownerTx.message ? (
              <p className="owner-pending" role="status">
                {ownerTx.message}
              </p>
            ) : null}
            {ownerTx.state === "error" && ownerTx.message ? (
              <p className="modal-error" role="alert">
                {ownerTx.message}
              </p>
            ) : null}
            {ownerTx.state === "confirmed" && ownerTx.txHash && ownerTx.explorerUrl ? (
              <div className="owner-tx" role="status">
                <span className="status-chip safe">Confirmed</span>
                <code className="owner-tx-hash">{ownerTx.txHash}</code>
                <a className="text-link" href={ownerTx.explorerUrl} target="_blank" rel="noopener noreferrer">
                  View on Stellar Expert
                </a>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="modal-section">
          <h3 className="modal-section-title">Policy simulator</h3>
          <p className="modal-section-note">
            Runs a real Testnet simulateTransaction in enforce mode with a read-only source account. No wallet or
            private key is required and nothing is submitted
          </p>
          <form
            className="sim-form"
            onSubmit={(event) => {
              event.preventDefault();
              void evaluatePolicy();
            }}
          >
            <label className="field">
              <span className="field-label">Recipient</span>
              <select value={recipient} onChange={(event) => setRecipient(event.target.value as "ok" | "bad")}>
                <option value="ok">merchant_ok, allowlisted</option>
                <option value="bad">merchant_bad, rogue</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Function</span>
              <select
                value={fn}
                onChange={(event) => setFn(event.target.value as PolicySimulationFunction)}
              >
                <option value="transfer">transfer</option>
                <option value="approve">approve</option>
                <option value="transfer_from">transfer_from</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Amount ({token})</span>
              <input
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(event) => setAmountInput(event.target.value)}
                placeholder="2"
                autoComplete="off"
              />
            </label>
            <button type="submit" className="btn btn-dark sim-submit" disabled={!session || simulating}>
              {simulating ? "Simulating" : "Evaluate policy"}
            </button>
          </form>

          {rpcError ? (
            <p className="modal-error" role="alert">
              RPC simulation unavailable. {rpcError}
            </p>
          ) : null}

          {rpcResult ? (
            <div className={`sim-result sim-result-${rpcResult.outcome.toLowerCase()}`} aria-live="polite">
              <div className="sim-result-head">
                <span className="sim-outcome">{rpcResult.outcome}</span>
                <code className="sim-code">
                  {rpcResult.errorCode !== null
                    ? `${rpcResult.errorName} (#${rpcResult.errorCode})`
                    : rpcResult.outcome === "APPROVED"
                      ? rpcResult.signatureRequired
                        ? "Policy passed, agent signature required to submit"
                        : "Simulation passed"
                      : rpcResult.errorName ?? "Simulation error"}
                </code>
              </div>
              <p className="sim-rpc-meta">
                LIVE RPC · authMode: enforce · {rpcResult.latencyMs} ms
              </p>
              <p className="sim-line">{rpcResult.line}</p>
              <p className="sim-detail">{rpcResult.detail}</p>
              {rpcResult.rawHostError ? (
                <p className="sim-raw">
                  <span className="mono-label">Raw RPC host error</span>
                  <code>{rpcResult.rawHostError}</code>
                </p>
              ) : null}
              {rpcResult.diagnostics.length > 0 ? (
                <details className="trace sim-rpc-trace">
                  <summary>Raw diagnostic trace</summary>
                  <div className="trace-body">
                    <p className="trace-label">Diagnostic events</p>
                    <pre className="trace-pre">{rpcResult.diagnostics.join("\n")}</pre>
                  </div>
                </details>
              ) : null}
              {session ? (
                <p className="sim-remaining">
                  Simulations do not mutate state. On-chain remaining daily budget {fmt(session.remaining)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="modal-section">
          <h3 className="modal-section-title">Session trace</h3>
          {trace.length === 0 ? (
            <p className="modal-section-note">No simulator runs yet</p>
          ) : (
            <ol className="sim-trace" aria-live="polite">
              {trace.map((entry) => (
                <li key={entry.n} className="sim-trace-item">
                  <span className="sim-trace-n">{entry.n}</span>
                  <span className="sim-trace-line">{entry.line}</span>
                  <span className={`sim-trace-outcome ${entry.outcome === "APPROVED" ? "is-approved" : "is-rejected"}`}>
                    {entry.label}
                  </span>
                  <span className="sim-trace-remaining">{entry.latencyMs} ms</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
