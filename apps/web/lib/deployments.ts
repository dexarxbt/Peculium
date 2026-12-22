import deploymentData from "../data/testnet.json";

export type Deployment = {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  explorerBaseUrl: string;
  contractId: string;
  wasmFile: string;
  wasmHash: string;
  token: {
    code: string;
    asset: string;
    contractId: string;
    issuer: string;
    decimals: number;
  };
  accounts: {
    owner: string;
    agent: string;
    merchant_ok: string;
    merchant_bad: string;
  };
  policy: {
    perTxCap: string;
    dailyCap: string;
    allowlistedMerchant: string;
  };
  transactions: Record<string, string>;
  explorer: Record<string, string>;
  demoTransfers: {
    label: string;
    hash: string;
    url: string;
    amount: string;
  }[];
};

export type TransactionRow = {
  step: string;
  detail: string;
  hash: string;
  url: string;
  kind: "setup" | "transfer";
};

const SETUP_TRANSACTIONS: { key: string; step: string; detail: string }[] = [
  { key: "tokenDeploy", step: "Deploy PUSD SAC", detail: "Stellar Asset Contract for PUSD (issuer: owner)" },
  { key: "wasmUpload", step: "Upload WASM", detail: "Peculium contract code, hash 807b1685…24a101a5" },
  { key: "contractDeploy", step: "Deploy & construct wallet", detail: "owner, per_tx_cap 5 PUSD, daily_cap 100 PUSD" },
  { key: "setAgent", step: "set_agent", detail: "Register agent as the delegated signer" },
  { key: "allowMerchant", step: "allow_merchant", detail: "Allowlist (PUSD SAC, merchant_ok)" },
  { key: "mint", step: "mint", detail: "1,000,000 PUSD to the wallet contract" },
  { key: "merchantOkTrustline", step: "Trustline: merchant_ok", detail: "PUSD trustline so the merchant can receive" },
  { key: "merchantBadTrustline", step: "Trustline: merchant_bad", detail: "PUSD trustline for the rogue-merchant test" },
];

// The data file is bundled into the build, so the dashboard works with only
// apps/web present (Vercel Root Directory = apps/web). `npm run build` first
// refreshes it from deployments/testnet.json when the full repo is available.
export function loadDeployment(): Deployment {
  return deploymentData as Deployment;
}

export function transactionRows(deployment: Deployment): TransactionRow[] {
  const rows: TransactionRow[] = [];
  for (const entry of SETUP_TRANSACTIONS) {
    const hash = deployment.transactions[entry.key];
    const url = deployment.explorer[entry.key];
    if (!hash || !url) continue;
    rows.push({ step: entry.step, detail: entry.detail, hash, url, kind: "setup" });
  }
  for (const transfer of deployment.demoTransfers) {
    rows.push({
      step: transfer.label,
      detail: "2 PUSD to allowlisted merchant_ok, authorized by the agent through the wallet's __check_auth",
      hash: transfer.hash,
      url: transfer.url,
      kind: "transfer",
    });
  }
  return rows;
}
