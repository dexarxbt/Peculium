"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { BLOCKED_PROOFS } from "@/lib/proofs";
import { formatAmount, shortHash } from "@/lib/format";

type TransferMeta = {
  label: string;
  hash: string;
  url: string;
  amount: string;
};

type LedgerProps = {
  transfers: TransferMeta[];
  tokenCode: string;
  decimals: number;
};

type Filter = "all" | "confirmed" | "rejected";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "confirmed", label: "Confirmed" },
  { id: "rejected", label: "Rejected" },
];

type ConfirmCard = {
  kind: "confirmed";
  index: number;
  title: string;
  caption: string;
  hash: string;
  url: string;
};

type RejectCard = {
  kind: "rejected";
  index: number;
  title: string;
  caption: string;
  code: number;
  rawHostError: string;
  diagnostics: readonly string[];
};

export function VerificationLedger({ transfers, tokenCode, decimals }: LedgerProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const thumbRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const update = () => {
      const index = FILTERS.findIndex((tab) => tab.id === filter);
      const active = tabRefs.current[index];
      const thumb = thumbRef.current;
      if (!active || !thumb) return;
      thumb.style.transform = `translate3d(${active.offsetLeft}px, 0, 0) scaleX(${active.offsetWidth})`;
    };
    const frame = requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    if (tabsRef.current) observer.observe(tabsRef.current);
    document.fonts.ready.then(update).catch(() => {});
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [filter]);

  const confirmed: ConfirmCard[] = transfers.map((transfer, index) => ({
    kind: "confirmed",
    index,
    title: `${formatAmount(BigInt(transfer.amount), decimals, tokenCode)} to merchant_ok`,
    caption: transfer.label,
    hash: transfer.hash,
    url: transfer.url,
  }));

  const rejected: RejectCard[] = BLOCKED_PROOFS.map((proof, index) => ({
    kind: "rejected",
    index,
    title: proof.variant,
    caption: proof.attempt,
    code: proof.code,
    rawHostError: proof.rawHostError,
    diagnostics: proof.diagnostics,
  }));

  const items: (ConfirmCard | RejectCard)[] =
    filter === "confirmed"
      ? confirmed
      : filter === "rejected"
        ? rejected
        : [...confirmed, ...rejected];

  return (
    <div className="ledger">
      <div className="ledger-tabs" role="tablist" aria-label="Verification ledger filter" ref={tabsRef}>
        {FILTERS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className={`ledger-tab${filter === tab.id ? " is-active" : ""}`}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
        <span className="ledger-tab-thumb" aria-hidden="true" ref={thumbRef} />
      </div>

      <div className="ledger-grid" key={filter} role="tabpanel" aria-live="polite">
        {items.map((item, position) =>
          item.kind === "confirmed" ? (
            <article
              key={item.hash}
              className="ledger-card ledger-card-confirmed"
              style={{ ["--i" as string]: String(position) }}
            >
              <div className="ledger-card-top">
                <span className="badge badge-live">Live</span>
                <span className="mono-meta">Confirmed on Testnet</span>
              </div>
              <h3 className="ledger-title">{item.title}</h3>
              <p className="ledger-caption">{item.caption}</p>
              <div className="ledger-hash-row">
                <code className="hash">{shortHash(item.hash)}</code>
                <CopyButton value={item.hash} label="Copy hash" className="copy-button" />
              </div>
              <div className="ledger-actions">
                <a className="text-link" href={item.url} target="_blank" rel="noopener noreferrer">
                  View on Stellar Expert
                </a>
              </div>
            </article>
          ) : (
            <article
              key={item.title}
              className="ledger-card ledger-card-rejected"
              style={{ ["--i" as string]: String(position) }}
            >
              <div className="ledger-card-top">
                <span className="badge badge-sim">Simulated</span>
                <span className="mono-meta">Enforce mode rejection</span>
              </div>
              <h3 className="ledger-title">{item.title}</h3>
              <p className="ledger-caption">{item.caption}</p>
              <div className="ledger-hash-row">
                <code className="hash">Error(Contract, #{item.code})</code>
              </div>
              <details className="trace">
                <summary>Technical trace</summary>
                <div className="trace-body">
                  <p className="trace-label">Raw RPC host error</p>
                  <code className="trace-code">{item.rawHostError}</code>
                  <p className="trace-label">Diagnostic events</p>
                  <pre className="trace-pre">{item.diagnostics.join("\n")}</pre>
                </div>
              </details>
            </article>
          ),
        )}
      </div>
    </div>
  );
}
