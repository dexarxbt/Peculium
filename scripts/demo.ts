import { readFileSync } from "node:fs";
import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
  authorizeEntry,
  authorizeInvocation,
  buildWithDelegatesEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

type Deployment = {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  explorerBaseUrl: string;
  contractId: string;
  wasmHash: string;
  token: { code: string; asset: string; contractId: string; issuer: string; decimals: number };
  accounts: { owner: string; agent: string; merchant_ok: string; merchant_bad: string };
  policy: { perTxCap: string; dailyCap: string; allowlistedMerchant: string };
};

type PolicyState = {
  agent: string | null;
  perTxCap: bigint;
  dailyCap: bigint;
  day: bigint;
  spent: bigint;
  walletBalance: bigint;
  okBalance: bigint;
  badBalance: bigint;
  badAllowance: bigint;
};

// Mirrors Error in contracts/peculium/src/lib.rs; the host reports the numeric
// code, which is the only stable identifier of a contract error on the wire.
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

// Optional overrides let a fresh clone run against its own Testnet deployment
// without editing deployments/testnet.json. Without any override the demo
// verifies the committed deployment and checks the keys against its metadata.
function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}
const walletId = env("CONTRACT_ID") ?? meta.contractId;
const tokenId = env("TOKEN_ID") ?? meta.token.contractId;
const merchantOkId = env("MERCHANT_OK") ?? meta.accounts.merchant_ok;
const merchantBadId = env("MERCHANT_BAD") ?? meta.accounts.merchant_bad;
const hasOverrides = Boolean(
  env("CONTRACT_ID") || env("TOKEN_ID") || env("MERCHANT_OK") || env("MERCHANT_BAD"),
);

const server = new rpc.Server(meta.rpcUrl);
const owner = keypairFromEnv("OWNER_SECRET", hasOverrides ? undefined : meta.accounts.owner);
const agent = keypairFromEnv("AGENT_SECRET", hasOverrides ? undefined : meta.accounts.agent);

const UNITS = 10n ** BigInt(meta.token.decimals);
const transferAmount = 2n * UNITS;
const approveAmount = UNITS;
const rogueAmount = UNITS;

function keypairFromEnv(name: string, expectedPublicKey?: string): Keypair {
  const secret = env(name);
  if (!secret) {
    throw new Error(`${name} is not set — copy .env.example to .env and add the throwaway Testnet secret`);
  }
  const keypair = Keypair.fromSecret(secret);
  if (expectedPublicKey && keypair.publicKey() !== expectedPublicKey) {
    throw new Error(
      `${name} does not match accounts in deployments/testnet.json (${expectedPublicKey}); ` +
        "set CONTRACT_ID, TOKEN_ID, MERCHANT_OK and MERCHANT_BAD to run against your own deployment",
    );
  }
  return keypair;
}

function fmt(units: bigint): string {
  const whole = units / UNITS;
  const frac = (units % UNITS).toString().padStart(meta.token.decimals, "0");
  return `${whole}.${frac} ${meta.token.code}`;
}

function fmtUnits(units: bigint): string {
  return `${fmt(units)} (${units} base units)`;
}

function txUrl(hash: string): string {
  return `${meta.explorerBaseUrl}/tx/${hash}`;
}

function json(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v));
}

function tokenArgs(from: string, to: string, amount: bigint): xdr.ScVal[] {
  return [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(amount, { type: "i128" })];
}

async function buildBaseTx(
  contractId: string,
  fn: string,
  args: xdr.ScVal[],
  auth?: xdr.SorobanAuthorizationEntry[],
): Promise<Transaction> {
  // Fresh source account per transaction: a reused Account would carry a stale
  // sequence number once the submitted transfer is included in a ledger.
  const account = await server.getAccount(owner.publicKey());
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: meta.networkPassphrase })
    .addOperation(Operation.invokeContractFunction({ contract: contractId, function: fn, args, auth }))
    .setTimeout(60)
    .build();
}

async function read<T>(contractId: string, fn: string, args: xdr.ScVal[] = []): Promise<T> {
  const tx = await buildBaseTx(contractId, fn, args);
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    throw new Error(`read ${fn} failed: ${rpc.Api.isSimulationError(sim) ? sim.error : "missing result"}`);
  }
  return scValToNative(sim.result.retval) as T;
}

async function readBalance(account: string): Promise<bigint> {
  try {
    return await read<bigint>(tokenId, "balance", [new Address(account).toScVal()]);
  } catch (err) {
    // The SAC reverts with TrustlineMissingError (#13) for a G-account that has
    // never held the asset; that account's balance is simply zero.
    if (err instanceof Error && err.message.includes("Error(Contract, #13)")) {
      return 0n;
    }
    throw err;
  }
}

async function readPolicy(): Promise<PolicyState> {
  const agentAddress = await read<string | null>(walletId, "agent");
  const perTx = await read<bigint>(walletId, "per_tx_cap");
  const daily = await read<bigint>(walletId, "daily_cap");
  const spend = await read<{ day: bigint; spent: bigint }>(walletId, "daily_spend");

  return {
    agent: agentAddress,
    perTxCap: BigInt(perTx),
    dailyCap: BigInt(daily),
    day: BigInt(spend.day),
    spent: BigInt(spend.spent),
    walletBalance: await readBalance(walletId),
    okBalance: await readBalance(merchantOkId),
    badBalance: await readBalance(merchantBadId),
    badAllowance: await read<bigint>(tokenId, "allowance", [
      new Address(walletId).toScVal(),
      new Address(merchantBadId).toScVal(),
    ]),
  };
}

// The wallet has no key of its own: its CAP-71 credentials name the registered
// agent as the sole delegated signer, and the agent signs the address-bound
// payload the host derives from the invocation below.
async function buildDelegatedTokenTx(fn: string, args: xdr.ScVal[]): Promise<Transaction> {
  const latest = await server.getLatestLedger();
  const validUntilLedgerSeq = latest.sequence + 1000;
  const invocation = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: new Address(tokenId).toScAddress(),
        functionName: fn,
        args,
      }),
    ),
    subInvocations: [],
  });
  // authorizeInvocation draws a random nonce, so re-running the demo never
  // reuses a nonce that the host already consumed for the wallet.
  const base = await authorizeInvocation({
    signer: agent,
    validUntilLedgerSeq,
    invocation,
    networkPassphrase: meta.networkPassphrase,
    publicKey: walletId,
  });
  const delegated = buildWithDelegatesEntry({
    entry: base,
    validUntilLedgerSeq,
    delegates: [{ address: agent.publicKey() }],
  });
  const auth = await authorizeEntry(delegated, agent, validUntilLedgerSeq, meta.networkPassphrase, agent.publicKey());
  return buildBaseTx(tokenId, fn, args, [auth]);
}

async function expectBlocked(tx: Transaction, expected: string): Promise<void> {
  // "enforce" makes the RPC run the host auth checks instead of recording them,
  // so the signed delegated entry reaches the wallet's __check_auth for real.
  const sim = await server.simulateTransaction(tx, undefined, "enforce");
  if (!rpc.Api.isSimulationSuccess(sim)) {
    const errorEvents = rpc.inspectDiagnosticEvents(sim).filter((event) => event.topics[0] === "error");
    const walletError = errorEvents.find(
      (event) => event.contractId === walletId && event.topics[1]?.type === "contract",
    );
    const code = walletError ? Number(walletError.topics[1].code) : NaN;
    const name = CONTRACT_ERRORS[code];

    console.log("  simulation (enforce): rejected by RPC — transaction not submitted");
    console.log(`  raw RPC host error  : ${sim.error}`);
    console.log("  diagnostic events   :");
    for (const event of errorEvents) {
      console.log(`    ${event.contractId ?? "host"}: topics=${json(event.topics)} data=${json(event.data)}`);
    }
    console.log(`  contract error      : ${name ?? "unknown"} (Error(Contract, #${code}))`);
    if (name !== expected) {
      throw new Error(`expected ${expected}, but the host rejected with ${name ?? code}`);
    }
    return;
  }
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`simulation failed without host diagnostics: ${sim.error}`);
  }
  throw new Error(`expected ${expected}, but simulation succeeded`);
}

async function submitTransfer(): Promise<string> {
  const tx = await buildDelegatedTokenTx("transfer", tokenArgs(walletId, merchantOkId, transferAmount));
  const sim = await server.simulateTransaction(tx, undefined, "enforce");
  if (!rpc.Api.isSimulationSuccess(sim)) {
    const detail = rpc.Api.isSimulationError(sim) ? sim.error : "unexpected simulation response";
    throw new Error(`valid transfer simulation failed: ${detail}`);
  }
  const assembled = rpc.assembleTransaction(tx, sim).build();
  assembled.sign(owner);

  const sent = await server.sendTransaction(assembled);
  if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
    throw new Error(`sendTransaction returned ${sent.status}: ${json(sent.errorResult ?? sent)}`);
  }
  const final = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`transaction ${sent.hash} finished with status ${final.status}`);
  }
  return sent.hash;
}

async function main() {
  console.log("Peculium Testnet demo");
  console.log(`  network         : ${meta.network} (${meta.networkPassphrase})`);
  console.log(`  rpc             : ${meta.rpcUrl}`);
  console.log(`  contract        : ${walletId}`);
  console.log(`  explorer        : ${meta.explorerBaseUrl}/contract/${walletId}`);
  console.log(`  token           : ${meta.token.code} (${meta.token.decimals} decimals) ${tokenId}`);
  console.log(`  agent           : ${agent.publicKey()}`);
  console.log();

  const initial = await readPolicy();
  console.log("[a] Initial policy state read from Testnet");
  console.log(`  owner           : ${owner.publicKey()}`);
  console.log(`  agent           : ${initial.agent}`);
  console.log(`  per_tx_cap      : ${fmtUnits(initial.perTxCap)}`);
  console.log(`  daily_cap       : ${fmtUnits(initial.dailyCap)}`);
  console.log(`  daily_spend     : day ${initial.day}, spent ${fmtUnits(initial.spent)}`);
  console.log(`  wallet balance  : ${fmtUnits(initial.walletBalance)}`);
  console.log(`  merchant_ok bal : ${fmtUnits(initial.okBalance)}`);
  console.log(`  merchant_bad bal: ${fmtUnits(initial.badBalance)}`);
  console.log();

  if (initial.agent !== agent.publicKey()) {
    throw new Error(`wallet agent is ${initial.agent}, expected ${agent.publicKey()}`);
  }
  // Caps come from chain state so the same script works for any valid policy.
  const perTxCap = initial.perTxCap;
  const dailyCap = initial.dailyCap;
  const overspendAmount = perTxCap + UNITS; // above the per-tx cap, still inside the daily cap
  if (initial.spent + transferAmount > dailyCap) {
    throw new Error(
      `daily cap reached for ledger day ${initial.day} (spent ${fmt(initial.spent)} of ${fmt(dailyCap)}); ` +
        "the valid transfer would be rejected with ExceedsDailyCap — re-run after the next ledger day",
    );
  }

  console.log(`[b] Valid transfer: ${fmt(transferAmount)} -> merchant_ok ${merchantOkId}`);
  const hash = await submitTransfer();
  console.log("  simulation (enforce): ok");
  console.log(`  submitted tx        : ${hash}`);
  console.log(`  explorer            : ${txUrl(hash)}`);
  console.log("  status              : SUCCESS");
  console.log();

  console.log(
    `[c] Blocked overspend: ${fmt(overspendAmount)} -> merchant_ok (per_tx_cap is ${fmt(perTxCap)})`,
  );
  const overspend = await buildDelegatedTokenTx(
    "transfer",
    tokenArgs(walletId, merchantOkId, overspendAmount),
  );
  await expectBlocked(overspend, "ExceedsPerTxCap");
  console.log();

  console.log(`[d] Blocked rogue merchant: ${fmt(rogueAmount)} -> merchant_bad ${merchantBadId}`);
  const rogue = await buildDelegatedTokenTx(
    "transfer",
    tokenArgs(walletId, merchantBadId, rogueAmount),
  );
  await expectBlocked(rogue, "MerchantNotAllowed");
  console.log();

  const latest = await server.getLatestLedger();
  console.log(
    `[e] Blocked approve bypass: approve(wallet -> merchant_bad, ${fmt(approveAmount)}, live_until_ledger ${latest.sequence + 10000})`,
  );
  const approveArgs = [
    new Address(walletId).toScVal(),
    new Address(merchantBadId).toScVal(),
    nativeToScVal(approveAmount, { type: "i128" }),
    nativeToScVal(latest.sequence + 10000, { type: "u32" }),
  ];
  const approve = await buildDelegatedTokenTx("approve", approveArgs);
  await expectBlocked(approve, "FunctionNotAllowed");
  console.log();

  const final = await readPolicy();
  console.log("[f] Updated policy state read back from Testnet");
  console.log(`  daily_spend       : day ${final.day}, spent ${fmtUnits(final.spent)}`);
  console.log(`  wallet balance    : ${fmtUnits(final.walletBalance)}`);
  console.log(`  merchant_ok bal   : ${fmtUnits(final.okBalance)}`);
  console.log(`  merchant_bad bal  : ${fmtUnits(final.badBalance)}`);
  console.log(`  merchant_bad allow: ${fmtUnits(final.badAllowance)}`);
  console.log();

  const dayRolledOver = final.day !== initial.day;
  const expectedSpent = dayRolledOver ? transferAmount : initial.spent + transferAmount;
  const expectedWallet = initial.walletBalance - transferAmount;
  const expectedOk = initial.okBalance + transferAmount;
  const checks: [string, boolean][] = [
    ["daily spend increased by exactly the submitted transfer", final.spent === expectedSpent],
    ["wallet balance decreased by exactly the submitted transfer", final.walletBalance === expectedWallet],
    ["merchant_ok balance increased by exactly the submitted transfer", final.okBalance === expectedOk],
    ["merchant_bad received nothing", final.badBalance === initial.badBalance],
    ["merchant_bad allowance is still zero", final.badAllowance === initial.badAllowance],
    ["blocked simulations left no state change", final.spent === expectedSpent && final.badBalance === initial.badBalance],
  ];
  for (const [label, ok] of checks) {
    console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}`);
  }
  if (checks.some(([, ok]) => !ok)) {
    throw new Error("post-run state verification failed");
  }
  console.log();
  console.log("Demo complete: 1 live transaction submitted, 3 attempts rejected at RPC simulation.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
