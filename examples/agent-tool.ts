// Usage (LLM tool-calling loop):
// 1. Register payMerchant as the pay_merchant tool with { token, recipient, amountPusd }.
// 2. Await the tool result and return this JSON object to the model unchanged.
// 3. When ok is false, the policy rejected the transfer; do not throw or retry blindly.
// 4. When ok is true, report txHash and explorerUrl to the user.

import { readFileSync } from "node:fs";
import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  authorizeInvocation,
  buildWithDelegatesEntry,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";

type Deployment = {
  networkPassphrase: string;
  rpcUrl: string;
  explorerBaseUrl: string;
  contractId: string;
  token: { code: string; contractId: string; decimals: number };
};

type PayMerchantInput = {
  token: string;
  recipient: string;
  amountPusd: string | number;
};

export type PayMerchantResult =
  | { ok: true; txHash: string; explorerUrl: string }
  | {
      ok: false;
      errorCode: number | null;
      errorName: string;
      rawHostError: string | null;
      message: string;
    };

const CONTRACT_ERRORS: Record<number, string> = {
  1: "Unauthorized",
  2: "AgentRevoked",
  3: "ExceedsPerTxCap",
  4: "ExceedsDailyCap",
  5: "TokenNotAllowed",
  6: "MerchantNotAllowed",
  7: "FunctionNotAllowed",
  8: "DelegationLoop",
  9: "InvalidPolicy",
};

const meta: Deployment = JSON.parse(
  readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"),
);

function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

function parseUnits(value: string | number, decimals: number): bigint | null {
  const raw = typeof value === "number" ? String(value) : value.trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) return null;
  const [whole, frac = ""] = raw.split(".");
  if (frac.length > decimals) return null;
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0");
}

/**
 * Execute one bounded PUSD transfer for an autonomous agent.
 *
 * Reads CONTRACT_ID, RPC_URL, AGENT_SECRET, and optional OWNER_SECRET from the
 * environment, falling back to deployments/testnet.json for non-secret values.
 * Policy denials return structured JSON instead of throwing.
 */
export async function payMerchant({
  token,
  recipient,
  amountPusd,
}: PayMerchantInput): Promise<PayMerchantResult> {
  const contractId = env("CONTRACT_ID") ?? meta.contractId;
  const rpcUrl = env("RPC_URL") ?? meta.rpcUrl;

  try {
    const units = parseUnits(amountPusd, meta.token.decimals);
    if (units === null || units <= 0n) {
      return {
        ok: false,
        errorCode: null,
        errorName: "InvalidAmount",
        rawHostError: null,
        message: `amountPusd must be a positive decimal with up to ${meta.token.decimals} decimals`,
      };
    }

    const agentSecret = env("AGENT_SECRET");
    if (!agentSecret) {
      return {
        ok: false,
        errorCode: null,
        errorName: "ConfigurationError",
        rawHostError: null,
        message: "AGENT_SECRET is required and must come from the environment",
      };
    }

    const agent = Keypair.fromSecret(agentSecret);
    const ownerSecret = env("OWNER_SECRET");
    const source = ownerSecret ? Keypair.fromSecret(ownerSecret) : agent;
    const server = new rpc.Server(rpcUrl);

    const [latest, account] = await Promise.all([
      server.getLatestLedger(),
      server.getAccount(source.publicKey()),
    ]);
    const validUntilLedgerSeq = latest.sequence + 1000;

    const args = [
      new Address(contractId).toScVal(),
      new Address(recipient).toScVal(),
      nativeToScVal(units, { type: "i128" }),
    ];
    const invocation = new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(token).toScAddress(),
          functionName: "transfer",
          args,
        }),
      ),
      subInvocations: [],
    });

    // CAP-71 delegated signer entry: the wallet delegates to the registered agent
    // and the agent signs the address-bound authorization payload.
    const base = await authorizeInvocation({
      signer: agent,
      validUntilLedgerSeq,
      invocation,
      networkPassphrase: meta.networkPassphrase,
      publicKey: contractId,
    });
    const delegated = buildWithDelegatesEntry({
      entry: base,
      validUntilLedgerSeq,
      delegates: [{ address: agent.publicKey() }],
    });
    const auth = await authorizeEntry(
      delegated,
      agent,
      validUntilLedgerSeq,
      meta.networkPassphrase,
      agent.publicKey(),
    );

    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: meta.networkPassphrase,
    })
      .addOperation(
        Operation.invokeContractFunction({
          contract: token,
          function: "transfer",
          args,
          auth: [auth],
        }),
      )
      .setTimeout(60)
      .build();

    // Step 1: enforce mode runs the wallet's __check_auth against current state.
    const sim = await server.simulateTransaction(tx, undefined, "enforce");
    if (!rpc.Api.isSimulationSuccess(sim)) {
      const errorEvents = rpc.inspectDiagnosticEvents(sim).filter((event) => event.topics[0] === "error");
      const walletError = errorEvents.find(
        (event) => event.contractId === contractId && event.topics[1]?.type === "contract",
      );
      const code = walletError ? Number(walletError.topics[1].code) : NaN;
      const errorName = Number.isFinite(code) ? CONTRACT_ERRORS[code] ?? "UnknownContractError" : "SimulationError";
      const rawHostError = rpc.Api.isSimulationError(sim) ? sim.error ?? null : null;
      return {
        ok: false,
        errorCode: Number.isFinite(code) ? code : null,
        errorName,
        rawHostError,
        message: Number.isFinite(code)
          ? `Peculium rejected the transfer with ${errorName} (#${code})`
          : `Peculium simulation failed: ${rawHostError ?? "no host diagnostics"}`,
      };
    }

    // Step 3: simulation passed. Assemble, sign, submit, and wait for SUCCESS.
    const assembled = rpc.assembleTransaction(tx, sim).build();
    assembled.sign(source);
    const sent = await server.sendTransaction(assembled);
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
      throw new Error(`sendTransaction returned ${sent.status}`);
    }
    const final = await server.pollTransaction(sent.hash, { attempts: 30 });
    if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`transaction ${sent.hash} finished with status ${final.status}`);
    }
    return {
      ok: true,
      txHash: sent.hash,
      explorerUrl: `${meta.explorerBaseUrl}/tx/${sent.hash}`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      errorCode: null,
      errorName: "ExecutionError",
      rawHostError: message,
      message: `Peculium tool call failed: ${message}`,
    };
  }
}
