import type { xdr } from "@stellar/stellar-sdk";

export const CONTRACT_ERRORS: Record<number, string> = {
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

export type SimulationFunction = "transfer" | "approve" | "transfer_from";
export type PolicySimulationFunction = SimulationFunction;

export type PolicySimulationParams = {
  rpcUrl: string;
  networkPassphrase: string;
  contractId: string;
  tokenId: string;
  agentAddress: string;
  sourceAccount: string;
  functionName: SimulationFunction;
  recipient: string;
  amount: bigint;
};

export type PolicySimulationResult = {
  outcome: "APPROVED" | "REJECTED";
  errorCode: number | null;
  errorName: string | null;
  rawHostError: string | null;
  detail: string;
  diagnostics: string[];
  latencyMs: number;
  policyPassed: boolean;
  signatureRequired: boolean;
};

function json(value: unknown): string {
  return JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item));
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Stellar RPC request timed out")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function buildArgs(
  stellar: Awaited<typeof import("@stellar/stellar-sdk")>,
  params: PolicySimulationParams,
  latestLedger: number,
): xdr.ScVal[] {
  const { Address, nativeToScVal } = stellar;
  const wallet = new Address(params.contractId).toScVal();
  const recipient = new Address(params.recipient).toScVal();
  const amount = nativeToScVal(params.amount, { type: "i128" });

  if (params.functionName === "approve") {
    return [
      wallet,
      recipient,
      amount,
      nativeToScVal(latestLedger + 10_000, { type: "u32" }),
    ];
  }
  if (params.functionName === "transfer_from") {
    return [wallet, wallet, recipient, amount];
  }
  return [wallet, recipient, amount];
}

export async function simulatePolicyCall(params: PolicySimulationParams): Promise<PolicySimulationResult> {
  const stellar = await import("@stellar/stellar-sdk");
  const {
    Address,
    BASE_FEE,
    Operation,
    TransactionBuilder,
    authorizeInvocation,
    buildWithDelegatesEntry,
    rpc,
    xdr,
  } = stellar;

  const server = new rpc.Server(params.rpcUrl);

  return withTimeout(
    (async () => {
      const [latest, account] = await Promise.all([
        server.getLatestLedger(),
        server.getAccount(params.sourceAccount),
      ]);
      const validUntilLedgerSeq = latest.sequence + 1000;
      const args = buildArgs(stellar, params, latest.sequence);

      const invocation = new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: new Address(params.tokenId).toScAddress(),
            functionName: params.functionName,
            args,
          }),
        ),
        subInvocations: [],
      });

      // The browser holds no agent key. The delegated entry names the stored agent
      // with an unsigned signature slot so policy checks run; policy rejections fire
      // before delegate_auth, and the finalized signature is only needed to submit.
      const unsigned = await authorizeInvocation({
        signer: async () => ({ signatureScVal: xdr.ScVal.scvVoid(), address: params.contractId }),
        validUntilLedgerSeq,
        invocation,
        networkPassphrase: params.networkPassphrase,
        publicKey: params.contractId,
      });
      const delegated = buildWithDelegatesEntry({
        entry: unsigned,
        validUntilLedgerSeq,
        delegates: [{ address: params.agentAddress }],
      });

      const tx = new TransactionBuilder(account, {
        fee: BASE_FEE,
        networkPassphrase: params.networkPassphrase,
      })
        .addOperation(
          Operation.invokeContractFunction({
            contract: params.tokenId,
            function: params.functionName,
            args,
            auth: [delegated],
          }),
        )
        .setTimeout(60)
        .build();

      const started = performance.now();
      const sim = await server.simulateTransaction(tx, undefined, "enforce");
      const latencyMs = Math.max(0, Math.round(performance.now() - started));

      const errorEvents = rpc.inspectDiagnosticEvents(sim).filter((event) => event.topics[0] === "error");
      const diagnostics = errorEvents.map(
        (event) => `${event.contractId ?? "host"}: topics=${json(event.topics)} data=${json(event.data)}`,
      );

      if (rpc.Api.isSimulationSuccess(sim)) {
        const signatureRequired = false;
        return {
          outcome: "APPROVED",
          errorCode: null,
          errorName: null,
          rawHostError: null,
          detail: "Simulation succeeded in enforce mode",
          diagnostics,
          latencyMs,
          policyPassed: true,
          signatureRequired,
        };
      }

      const rawHostError = rpc.Api.isSimulationError(sim) ? sim.error : "Simulation failed without host diagnostics";
      const walletError = errorEvents.find(
        (event) => event.contractId === params.contractId && event.topics[1]?.type === "contract",
      );
      const code = walletError ? Number(walletError.topics[1].code) : NaN;

      if (Number.isFinite(code)) {
        const name = CONTRACT_ERRORS[code] ?? "UnknownContractError";
        return {
          outcome: "REJECTED",
          errorCode: code,
          errorName: name,
          rawHostError,
          detail: `Contract error ${name} (#${code}) returned by __check_auth`,
          diagnostics,
          latencyMs,
          policyPassed: false,
          signatureRequired: false,
        };
      }

      const reachedDelegateAuth = diagnostics.some((line) => line.includes("delegate_account_auth"));
      if (reachedDelegateAuth && rawHostError.includes("Error(Auth, InvalidAction)")) {
        return {
          outcome: "APPROVED",
          errorCode: null,
          errorName: null,
          rawHostError,
          detail:
            "Policy checks passed. RPC stopped at delegate_account_auth because this read-only simulation has no agent signature; submitting requires an agent-signed delegated entry",
          diagnostics,
          latencyMs,
          policyPassed: true,
          signatureRequired: true,
        };
      }

      return {
        outcome: "REJECTED",
        errorCode: null,
        errorName: "SimulationError",
        rawHostError,
        detail: "RPC rejected the simulation without a decoded contract error",
        diagnostics,
        latencyMs,
        policyPassed: false,
        signatureRequired: false,
      };
    })(),
    25_000,
  );
}
