"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchLivePolicy } from "@/app/actions";
import type { ClientPolicyState } from "@/lib/chain";
import { formatAmount, formatUnits, parseUnits, shortHash } from "@/lib/format";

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

type SimResult = {
  outcome: "APPROVED" | "REJECTED";
  guard: string;
  code: string;
  detail: string;
  line: string;
  remaining: string;
};

type TraceEntry = {
  n: number;
  line: string;
  outcome: "APPROVED" | "REJECTED";
  guard: string;
  remaining: string;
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

export function InspectModal({ onClose, config }: Props) {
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
  const [fn, setFn] = useState("transfer");
  const [amountInput, setAmountInput] = useState("2");
  const [result, setResult] = useState<SimResult | null>(null);
  const [trace, setTrace] = useState<TraceEntry[]>([]);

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
  }, []);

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

  function evaluate() {
    if (!session) return;
    const decimals = config.decimals;
    const amount = parseUnits(amountInput, decimals);
    const amountText = amount === null ? (amountInput.trim() || "0") : formatUnits(amount, decimals);
    const token = config.tokenCode;
    const recipientLabel = recipient === "ok" ? "merchant_ok" : "merchant_bad";
    const line = `${fn} ${amountText} ${token} to ${recipientLabel}`;

    let outcome: "APPROVED" | "REJECTED" = "APPROVED";
    let guard = "All guards passed";
    let code = "All guards passed";
    let detail = "Within the per-tx cap, the remaining daily budget, and the allowlist";
    let nextRemaining = session.remaining;

    if (fn !== "transfer") {
      outcome = "REJECTED";
      guard = "FunctionNotAllowed";
      code = "Error(Contract, #7)";
      detail = "Only transfer is allowed. approve and transfer_from fail before any cap check";
    } else if (amount === null || amount <= 0n) {
      outcome = "REJECTED";
      guard = "FunctionNotAllowed";
      code = "Error(Contract, #7)";
      detail = "Amount must be a positive PUSD value with up to 7 decimals";
    } else if (recipient === "bad") {
      outcome = "REJECTED";
      guard = "MerchantNotAllowed";
      code = "Error(Contract, #6)";
      detail = "Recipient is not on the allowlist for this token";
    } else if (amount > session.perTxCap) {
      outcome = "REJECTED";
      guard = "ExceedsPerTxCap";
      code = "Error(Contract, #3)";
      detail = `Amount exceeds the per-tx cap of ${formatAmount(session.perTxCap, decimals, token)}`;
    } else if (amount > session.remaining) {
      outcome = "REJECTED";
      guard = "ExceedsDailyCap";
      code = "Error(Contract, #4)";
      detail = `Amount exceeds the remaining daily budget of ${formatAmount(session.remaining, decimals, token)}`;
    } else {
      nextRemaining = session.remaining - amount;
      setSession({ ...session, spent: session.spent + amount, remaining: nextRemaining });
    }

    const remainingText = formatAmount(nextRemaining, decimals, token);
    setResult({ outcome, guard, code, detail, line, remaining: remainingText });
    setTrace((previous) => [
      ...previous,
      { n: previous.length + 1, line, outcome, guard, remaining: remainingText },
    ]);
  }

  const decimals = config.decimals;
  const token = config.tokenCode;
  const fmt = (value: bigint) => formatAmount(value, decimals, token);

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
                  Current ledger <code>{ledgerFetch.state === "ok" && ledgerFetch.sequence ? ledgerFetch.sequence : ledger}</code>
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

        <div className="modal-section">
          <h3 className="modal-section-title">Policy simulator</h3>
          <p className="modal-section-note">
            Runs the same guard order as __check_auth against the remaining daily budget. Approved runs update this
            session only; nothing is submitted on chain
          </p>
          <form
            className="sim-form"
            onSubmit={(event) => {
              event.preventDefault();
              evaluate();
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
              <select value={fn} onChange={(event) => setFn(event.target.value)}>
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
            <button type="submit" className="btn btn-dark sim-submit" disabled={!session}>
              Evaluate policy
            </button>
          </form>

          {result ? (
            <div className={`sim-result sim-result-${result.outcome.toLowerCase()}`} aria-live="polite">
              <div className="sim-result-head">
                <span className="sim-outcome">{result.outcome}</span>
                <code className="sim-code">{result.outcome === "APPROVED" ? result.code : `${result.guard} ${result.code}`}</code>
              </div>
              <p className="sim-line">{result.line}</p>
              <p className="sim-detail">{result.detail}</p>
              <p className="sim-remaining">Remaining daily budget {result.remaining}</p>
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
                    {entry.outcome === "APPROVED" ? entry.outcome : entry.guard}
                  </span>
                  <span className="sim-trace-remaining">{entry.remaining}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
