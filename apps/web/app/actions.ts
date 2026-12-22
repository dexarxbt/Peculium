"use server";

import { readPolicy } from "@/lib/chain";
import type { ClientPolicyState } from "@/lib/chain";
import { loadDeployment } from "@/lib/deployments";

export async function fetchLivePolicy(): Promise<ClientPolicyState> {
  const result = await readPolicy(loadDeployment());
  if (!result.ok) return { ok: false, error: result.error };
  const s = result.snapshot;
  return {
    ok: true,
    ledger: result.ledger,
    agent: s.agent,
    perTxCap: s.perTxCap.toString(),
    dailyCap: s.dailyCap.toString(),
    day: s.day.toString(),
    spent: s.spent.toString(),
    walletBalance: s.walletBalance.toString(),
  };
}
