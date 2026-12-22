// Exact diagnostic event lines printed by `npm run demo` during the enforced
// RPC simulations on 2026-12-21. The transaction was never assembled or sent.
export const BLOCKED_PROOFS = [
  {
    id: "exceeds-per-tx-cap",
    variant: "ExceedsPerTxCap",
    code: 3,
    attempt: "6 PUSD -> merchant_ok, above the 5 PUSD per-tx cap",
    rawHostError: "HostError: Error(Auth, InvalidAction)",
    diagnostics: [
      'CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV: topics=["error",{"type":"contract","code":3}] data="escalating Ok(ScErrorType::Contract) frame-exit to Err"',
      'CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B: topics=["error",{"type":"system","errorType":"sceAuth","code":6,"value":"scecInvalidAction"}] data=["failed account authentication with error","CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV",{"type":"contract","code":3}]',
    ],
  },
  {
    id: "merchant-not-allowed",
    variant: "MerchantNotAllowed",
    code: 6,
    attempt: "1 PUSD -> merchant_bad, which is not on the (token, recipient) allowlist",
    rawHostError: "HostError: Error(Auth, InvalidAction)",
    diagnostics: [
      'CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV: topics=["error",{"type":"contract","code":6}] data="escalating Ok(ScErrorType::Contract) frame-exit to Err"',
      'CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B: topics=["error",{"type":"system","errorType":"sceAuth","code":6,"value":"scecInvalidAction"}] data=["failed account authentication with error","CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV",{"type":"contract","code":6}]',
    ],
  },
  {
    id: "function-not-allowed",
    variant: "FunctionNotAllowed",
    code: 7,
    attempt: "approve(wallet -> merchant_bad, 1 PUSD, live_until_ledger +10000): only transfer is allowed",
    rawHostError: "HostError: Error(Auth, InvalidAction)",
    diagnostics: [
      'CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV: topics=["error",{"type":"contract","code":7}] data="escalating Ok(ScErrorType::Contract) frame-exit to Err"',
      'CAPTY7TO4NY7HTU2DGEEBHLH5SMP4HCR2TCL4MA7E6DYHC4PITGJ364B: topics=["error",{"type":"system","errorType":"sceAuth","code":6,"value":"scecInvalidAction"}] data=["failed account authentication with error","CBNVVJ3JLM67QA6RKLNDRYL3XQ4IMWWHGAWRTMSIC3Q4FDSI5IS7IUGV",{"type":"contract","code":7}]',
    ],
  },
] as const;

export const ERROR_TABLE = [
  { code: 1, variant: "Unauthorized", when: "Transfer not from the wallet, or a missing, extra, or wrong delegated signer" },
  { code: 2, variant: "AgentRevoked", when: "No agent registered (never set or removed with revoke_agent)" },
  { code: 3, variant: "ExceedsPerTxCap", when: "Sum of transfer amounts in the auth entry exceeds per_tx_cap" },
  { code: 4, variant: "ExceedsDailyCap", when: "Today's cumulative spend would exceed daily_cap" },
  { code: 5, variant: "TokenNotAllowed", when: "Contract being called is not an allowlisted token" },
  { code: 6, variant: "MerchantNotAllowed", when: "Recipient is not allowlisted for that token (or is a muxed destination)" },
  { code: 7, variant: "FunctionNotAllowed", when: "Function is not transfer, arguments are malformed, or amount is negative" },
  { code: 8, variant: "DelegationLoop", when: "Agent is the wallet itself, or set_agent would close a delegation cycle" },
  { code: 9, variant: "InvalidPolicy", when: "Caps are not both positive with per_tx_cap <= daily_cap, or stored policy is missing" },
] as const;
