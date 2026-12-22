"use client";

import { useState } from "react";

type ModelId = "key" | "check";

const MODELS: Record<
  ModelId,
  {
    tab: string;
    label: string;
    badge: string;
    tone: "danger" | "safe";
    rows: { title: string; body: string; outcome: string }[];
  }
> = {
  key: {
    tab: "Unbounded Key",
    label: "Raw private key in an agent runtime",
    badge: "No runtime check",
    tone: "danger",
    rows: [
      {
        title: "Prompt injection",
        body: "The agent holds a signing key, so any instruction that reaches the model can be signed and broadcast",
        outcome: "No policy gate",
      },
      {
        title: "Infinite loop",
        body: "A looping agent keeps signing transfers until the account balance reaches zero",
        outcome: "No spend ceiling",
      },
      {
        title: "Rogue transfer",
        body: "A swapped recipient address is signed like any other transfer because nothing checks the destination",
        outcome: "No recipient allowlist",
      },
    ],
  },
  check: {
    tab: "__check_auth",
    label: "Delegated signer on a Soroban contract account",
    badge: "Enforced before funds move",
    tone: "safe",
    rows: [
      {
        title: "Prompt injection",
        body: "A call only reaches the token after __check_auth matches the token, the function transfer, and the allowlisted recipient",
        outcome: "Rejected with FunctionNotAllowed or MerchantNotAllowed",
      },
      {
        title: "Infinite loop",
        body: "Per-tx and daily caps bound the loss even if the agent keeps signing, because every authorization reads contract storage",
        outcome: "Rejected with ExceedsPerTxCap or ExceedsDailyCap",
      },
      {
        title: "Rogue transfer",
        body: "An unknown merchant fails the pair lookup before the token contract is invoked and before any balance changes",
        outcome: "Rejected with MerchantNotAllowed",
      },
    ],
  },
};

export function ThreatSwitch() {
  const [model, setModel] = useState<ModelId>("key");
  const active = MODELS[model];

  return (
    <div className="switch-card" data-reveal>
      <div className="switch-bar">
        <div
          className="segmented"
          role="tablist"
          aria-label="Authorization model"
          style={{ ["--seg" as string]: model === "check" ? "1" : "0" }}
        >
          {(Object.keys(MODELS) as ModelId[]).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`model-tab-${id}`}
              aria-selected={model === id}
              aria-controls="model-panel"
              className={`segmented-button${model === id ? " is-active" : ""}`}
              onClick={() => setModel(id)}
            >
              {MODELS[id].tab}
            </button>
          ))}
        </div>
        <p className="switch-hint">Same agent under two authorization models</p>
      </div>

      <div
        key={model}
        id="model-panel"
        role="tabpanel"
        aria-labelledby={`model-tab-${model}`}
        aria-live="polite"
        className="switch-panel"
      >
        <div className="switch-panel-head">
          <div>
            <p className="mono-label">Model</p>
            <p className="switch-model">{active.label}</p>
          </div>
          <span className={`status-chip ${active.tone}`}>{active.badge}</span>
        </div>
        <div className="switch-rows">
          {active.rows.map((row) => (
            <div key={row.title} className="switch-row">
              <h3 className="switch-row-title">{row.title}</h3>
              <p className="switch-row-body">{row.body}</p>
              <p className="switch-row-outcome">{row.outcome}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
