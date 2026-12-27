import type { xdr } from "@stellar/stellar-sdk";
import type { SwkAppTheme } from "@stellar-wallets-kit/kit";

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";
export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

type KitModule = typeof import("@stellar-wallets-kit/kit");

const KIT_THEME: SwkAppTheme = {
  background: "#F6F4F1",
  "background-secondary": "#EBE9E4",
  "foreground-strong": "#111110",
  foreground: "#111110",
  "foreground-secondary": "#55524C",
  primary: "#0E0F0E",
  "primary-foreground": "#C9FFF0",
  transparent: "transparent",
  lighter: "#F6F4F1",
  light: "#EBE9E4",
  "light-gray": "#D3CFC7",
  gray: "#55524C",
  danger: "#FF0033",
  border: "#D3CFC7",
  shadow: "none",
  "border-radius": "8px",
  "font-family": "var(--font-sans), Arial, sans-serif",
  "primary-hover": "#1F211F",
  "focus-ring": "#0A5C46",
  success: "#0A5C46",
  overlay: "rgba(14, 15, 14, 0.58)",
  "font-monospace": "var(--font-mono), monospace",
};

let kitPromise: Promise<KitModule> | null = null;
let initialized = false;
let connectedAddress: string | null = null;

function readableWalletError(error: unknown, fallback: string): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : error && typeof error === "object" && "message" in error
          ? String((error as { message: unknown }).message)
          : "";
  if (/cancel|denied|declin|reject|closed|dismiss/i.test(raw)) return "Wallet request cancelled";
  return raw || fallback;
}

async function ensureKit(): Promise<KitModule> {
  if (typeof window === "undefined") {
    throw new Error("Wallet connection is only available in the browser");
  }
  if (!kitPromise) {
    kitPromise = (async () => {
      const [kit, modules] = await Promise.all([
        import("@stellar-wallets-kit/kit"),
        import("@stellar-wallets-kit/modules"),
      ]);
      if (!initialized) {
        kit.StellarWalletsKit.init({
          modules: modules.defaultModules(),
          network: kit.Networks.TESTNET,
          theme: KIT_THEME,
        });
        initialized = true;
      }
      return kit;
    })();
  }
  return kitPromise;
}

export async function connectWallet(): Promise<string> {
  const kit = await ensureKit();
  try {
    const { address } = await kit.StellarWalletsKit.authModal();
    if (!address) throw new Error("No wallet address returned");
    connectedAddress = address;
    return address;
  } catch (error) {
    throw new Error(readableWalletError(error, "Wallet connection failed"));
  }
}

export async function disconnectWallet(): Promise<void> {
  connectedAddress = null;
  if (!kitPromise) return;
  try {
    const kit = await kitPromise;
    await kit.StellarWalletsKit.disconnect();
  } catch {
    // The local session is already cleared; a wallet-side disconnect error is not fatal.
  }
}

export function getConnectedAddress(): string | null {
  return connectedAddress;
}

export type ContractCall = {
  contractId: string;
  functionName: string;
  args: xdr.ScVal[];
  address: string;
};

export type ContractCallResult = {
  txHash: string;
  explorerUrl: string;
};

export async function signAndSubmitContractCall(call: ContractCall): Promise<ContractCallResult> {
  const kit = await ensureKit();
  try {
    const stellar = await import("@stellar/stellar-sdk");
    const server = new stellar.rpc.Server(TESTNET_RPC_URL);
    const account = await server.getAccount(call.address);
    const tx = new stellar.TransactionBuilder(account, {
      fee: stellar.BASE_FEE,
      networkPassphrase: TESTNET_PASSPHRASE,
    })
      .addOperation(
        stellar.Operation.invokeContractFunction({
          contract: call.contractId,
          function: call.functionName,
          args: call.args,
        }),
      )
      .setTimeout(60)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (!stellar.rpc.Api.isSimulationSuccess(sim)) {
      const detail = stellar.rpc.Api.isSimulationError(sim) ? sim.error : "Simulation failed";
      throw new Error(detail || "Simulation failed");
    }

    const assembled = stellar.rpc.assembleTransaction(tx, sim).build();
    const signed = await kit.StellarWalletsKit.signTransaction(assembled.toXDR(), {
      networkPassphrase: TESTNET_PASSPHRASE,
      address: call.address,
    });
    const signedTx = stellar.TransactionBuilder.fromXDR(signed.signedTxXdr, TESTNET_PASSPHRASE);
    const sent = await server.sendTransaction(signedTx);
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
      throw new Error(`sendTransaction returned ${sent.status}`);
    }
    const final = await server.pollTransaction(sent.hash, { attempts: 30 });
    if (final.status !== stellar.rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`Transaction ${sent.hash} finished with status ${final.status}`);
    }
    return {
      txHash: sent.hash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${sent.hash}`,
    };
  } catch (error) {
    throw new Error(readableWalletError(error, "Wallet transaction failed"));
  }
}
