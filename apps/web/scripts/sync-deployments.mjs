import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Refresh the committed copy when the full repo is present. On Vercel with
// Root Directory = apps/web the parent file is absent, so data/testnet.json
// (committed) is used as-is and the build stays self-contained.
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.resolve(appRoot, "..", "..", "deployments", "testnet.json");
const target = path.join(appRoot, "data", "testnet.json");

if (existsSync(source)) {
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(source, target);
  console.log("Synced deployments/testnet.json -> apps/web/data/testnet.json");
} else {
  console.log("deployments/testnet.json not found; using committed apps/web/data/testnet.json");
}
