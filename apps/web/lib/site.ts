export const siteName = "Peculium";

export const siteDescription =
  "Read-only dashboard for Peculium, a delegated agent policy wallet on Stellar Testnet: live policy state, verified transactions, and blocked attack proofs.";

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();

// Canonical origin used for metadata, sitemap, and robots. Replace it with the
// real HTTPS deployment origin at build time.
export const siteUrl = (configuredSiteUrl || "https://peculium.example").replace(/\/+$/, "");

export const gscVerification = process.env.NEXT_PUBLIC_GSC_VERIFICATION?.trim() || undefined;

export const githubRepo = "https://github.com/dexarxbt/peculium";
export const githubReadme = `${githubRepo}/blob/main/README.md`;
export const githubDemo = `${githubRepo}/blob/main/scripts/demo.ts`;
export const githubContract = `${githubRepo}/blob/main/contracts/peculium/src/lib.rs`;

export const homeMeta = {
  title: "Peculium Testnet dashboard - live policy state and attack proofs",
  description:
    "Live on-chain policy state for the Peculium wallet on Stellar Testnet: agent, per-tx and daily caps, daily spend, balances, verified transactions, and simulated attack rejections.",
  openGraphTitle: "Peculium Testnet dashboard",
};

export const securityMeta = {
  title: "Security model",
  description:
    "How Peculium's __check_auth enforces the owner-set policy for a delegated agent, the error codes it returns, and what its guarantees do not cover.",
  openGraphTitle: "Peculium security model",
};
