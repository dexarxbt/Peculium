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

// The data file is bundled into the build, so the dashboard works with only
// apps/web present (Vercel Root Directory = apps/web). `npm run build` first
// refreshes it from deployments/testnet.json when the full repo is available.
export function loadDeployment(): Deployment {
  return deploymentData as Deployment;
}
