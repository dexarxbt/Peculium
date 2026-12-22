import {
  Account,
  Address,
  BASE_FEE,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import type { Deployment } from "./deployments";

export type PolicySnapshot = {
  agent: string | null;
  perTxCap: bigint;
  dailyCap: bigint;
  day: bigint;
  spent: bigint;
  walletBalance: bigint;
  merchantOkBalance: bigint;
  merchantBadBalance: bigint;
};

export type PolicyResult =
  | { ok: true; snapshot: PolicySnapshot; ledger: number }
  | { ok: false; error: string };

// Serializable shape for client components and server actions; bigint values
// cross the boundary as decimal strings.
export type ClientPolicyState =
  | {
      ok: true;
      ledger: number;
      agent: string | null;
      perTxCap: string;
      dailyCap: string;
      day: string;
      spent: string;
      walletBalance: string;
    }
  | { ok: false; error: string };

// The SAC reverts with TrustlineMissingError (contract error #13) when a
// G-account has never held the asset; for the dashboard that balance is zero.
const TRUSTLINE_MISSING = "Error(Contract, #13)";

async function simulateRead<T>(
  server: rpc.Server,
  account: Account,
  deployment: Deployment,
  contractId: string,
  fn: string,
  args: xdr.ScVal[] = [],
): Promise<T> {
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: deployment.networkPassphrase,
  })
    .addOperation(Operation.invokeContractFunction({ contract: contractId, function: fn, args }))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    const detail = rpc.Api.isSimulationError(sim) ? sim.error : undefined;
    throw new Error(detail || `simulation of ${fn} returned no result`);
  }
  return scValToNative(sim.result.retval) as T;
}

export async function readPolicy(deployment: Deployment): Promise<PolicyResult> {
  const server = new rpc.Server(deployment.rpcUrl);
  try {
    const [latest, account] = await Promise.all([
      server.getLatestLedger(),
      server.getAccount(deployment.accounts.owner),
    ]);

    const wallet = deployment.contractId;
    const token = deployment.token.contractId;
    const balanceOf = async (accountId: string): Promise<bigint> => {
      try {
        const value = await simulateRead<bigint>(server, account, deployment, token, "balance", [
          new Address(accountId).toScVal(),
        ]);
        return BigInt(value);
      } catch (err) {
        if (err instanceof Error && err.message.includes(TRUSTLINE_MISSING)) return 0n;
        throw err;
      }
    };

    // All reads share the simulated source account and run in parallel; none
    // of them require auth or mutate state.
    const [agent, perTxCap, dailyCap, spend, walletBalance, merchantOkBalance, merchantBadBalance] =
      await Promise.all([
        simulateRead<string | null>(server, account, deployment, wallet, "agent"),
        simulateRead<bigint>(server, account, deployment, wallet, "per_tx_cap"),
        simulateRead<bigint>(server, account, deployment, wallet, "daily_cap"),
        simulateRead<{ day: bigint; spent: bigint }>(server, account, deployment, wallet, "daily_spend"),
        balanceOf(wallet),
        balanceOf(deployment.accounts.merchant_ok),
        balanceOf(deployment.accounts.merchant_bad),
      ]);

    return {
      ok: true,
      ledger: latest.sequence,
      snapshot: {
        agent: agent ? String(agent) : null,
        perTxCap: BigInt(perTxCap),
        dailyCap: BigInt(dailyCap),
        day: BigInt(spend.day),
        spent: BigInt(spend.spent),
        walletBalance,
        merchantOkBalance,
        merchantBadBalance,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
