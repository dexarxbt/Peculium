"use client";

import { useState } from "react";

type GateId = "delegate" | "check-auth" | "cap" | "allowlist" | "approved" | "rejected";

const GATES: { id: GateId; label: string; rule: string; failure: string; code: string }[] = [
  {
    id: "delegate",
    label: "Agent signs",
    rule: "The credential must carry an AddressWithDelegates entry whose delegated signer list is exactly the stored agent address.",
    failure: "A missing, extra, or different delegate fails with Unauthorized (#1). A wallet with no registered agent fails with AgentRevoked (#2).",
    code: "Error(Contract, #1)",
  },
  {
    id: "check-auth",
    label: "__check_auth",
    rule: "Every context must be a contract call to transfer with exactly three arguments: from equals the wallet, the recipient decodes as a plain address, and the amount is a non-negative i128.",
    failure: "approve, transfer_from, malformed arguments, any other function, and negative amounts fail with FunctionNotAllowed (#7).",
    code: "Error(Contract, #7)",
  },
  {
    id: "cap",
    label: "Cap check",
    rule: "Amounts are summed across all contexts in the authorization entry. The sum must fit per_tx_cap, and the cumulative spend for the ledger day must fit daily_cap.",
    failure: "A transfer above the per-tx ceiling fails with ExceedsPerTxCap (#3). Crossing the daily ceiling fails with ExceedsDailyCap (#4).",
    code: "Error(Contract, #3)",
  },
  {
    id: "allowlist",
    label: "Allowlist check",
    rule: "The target contract must be an allowlisted token, and the token and recipient pair must match an allowlisted entry exactly. There is no wildcard.",
    failure: "An unknown token fails with TokenNotAllowed (#5). An unknown recipient fails with MerchantNotAllowed (#6).",
    code: "Error(Contract, #5)",
  },
  {
    id: "approved",
    label: "Approved",
    rule: "When every gate passes, daily spend is written before delegate_auth forwards authorization to the agent. The token transfer then executes atomically.",
    failure: "A failed delegate_auth check reverts the whole invocation, including the spend write.",
    code: "All checks passed",
  },
  {
    id: "rejected",
    label: "Rejected",
    rule: "The first failing guard returns its typed error and rolls back every state change in the invocation. No partial spend is recorded.",
    failure: "Error codes stay stable across upgrades so clients can match on them in diagnostic events.",
    code: "Error(Contract, #N)",
  },
];

export function PolicyFlow() {
  const [activeId, setActiveId] = useState<GateId>("check-auth");
  const active = GATES.find((gate) => gate.id === activeId) ?? GATES[1];

  const select = (id: GateId) => setActiveId(id);

  return (
    <div className="flow-card" data-reveal>
      <div className="flow-map" role="group" aria-label="Policy flow gates">
        <div className="flow-track">
          {GATES.slice(0, 4).map((gate) => (
            <button
              key={gate.id}
              type="button"
              className={`flow-node${activeId === gate.id ? " is-active" : ""}`}
              aria-pressed={activeId === gate.id}
              onClick={() => select(gate.id)}
              onMouseEnter={() => select(gate.id)}
              onFocus={() => select(gate.id)}
            >
              <span className="flow-node-dot" aria-hidden="true" />
              {gate.label}
            </button>
          ))}
        </div>
        <div className="flow-outcomes">
          {GATES.slice(4).map((gate) => (
            <button
              key={gate.id}
              type="button"
              className={`flow-outcome flow-outcome-${gate.id}${activeId === gate.id ? " is-active" : ""}`}
              aria-pressed={activeId === gate.id}
              onClick={() => select(gate.id)}
              onMouseEnter={() => select(gate.id)}
              onFocus={() => select(gate.id)}
            >
              {gate.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flow-detail" aria-live="polite">
        <div className="flow-detail-head">
          <p className="mono-label">Selected gate</p>
          <span className="flow-code">{active.code}</span>
        </div>
        <h3 className="flow-detail-title">{active.label}</h3>
        <p className="flow-detail-text">{active.rule}</p>
        <p className="flow-detail-failure">{active.failure}</p>
      </div>
    </div>
  );
}
