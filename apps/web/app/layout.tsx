import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { loadDeployment } from "@/lib/deployments";
import { gscVerification, siteDescription, siteName, siteUrl } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Peculium - delegated agent policy wallet on Stellar Testnet",
    template: "%s | Peculium",
  },
  description: siteDescription,
  applicationName: siteName,
  authors: [{ name: siteName }],
  creator: siteName,
  publisher: siteName,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName,
    locale: "en_US",
    url: siteUrl,
    title: "Peculium - delegated agent policy wallet on Stellar Testnet",
    description: siteDescription,
  },
  twitter: {
    card: "summary_large_image",
    title: "Peculium - delegated agent policy wallet on Stellar Testnet",
    description: siteDescription,
  },
  verification: gscVerification ? { google: gscVerification } : undefined,
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fafafa",
  colorScheme: "light",
};

const navigation = [
  { href: "/#policy", label: "Policy" },
  { href: "/#transactions", label: "Transactions" },
  { href: "/#blocked-attacks", label: "Blocked attacks" },
  { href: "/#reproduce", label: "Reproduce" },
  { href: "/security", label: "Security" },
];

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: `${siteUrl}/`,
      name: siteName,
      description: siteDescription,
      inLanguage: "en",
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${siteUrl}/#application`,
      name: siteName,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      url: `${siteUrl}/`,
      description:
        "Read-only dashboard for a delegated agent policy wallet on Stellar Testnet. It reads policy state from Stellar Testnet RPC and lists verified transactions and simulated attack rejections.",
      isAccessibleForFree: true,
    },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const deployment = loadDeployment();
  const contractUrl =
    deployment.explorer.contract ?? `${deployment.explorerBaseUrl}/contract/${deployment.contractId}`;

  return (
    <html lang="en">
      <head>
        <script
          type="application/ld+json"
          // Prevents a closing tag inside a string from ending the script early.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
        />
      </head>
      <body>
        <div className="site">
          <header className="site-header">
            <div className="brand-row">
              <Link href="/" className="brand">
                Peculium
              </Link>
              <span className="badge">Stellar Testnet</span>
            </div>
            <p className="tagline">
              Delegated agent policy wallet: owner-set caps and recipient allowlist enforced on-chain in{" "}
              <code>__check_auth</code>.
            </p>
            <p className="contract-line">
              <span className="label">Contract</span>
              <a
                href={contractUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Contract ${deployment.contractId} on Stellar Expert (opens in new tab)`}
              >
                {deployment.contractId}
              </a>
            </p>
            <nav className="site-nav" aria-label="Primary">
              {navigation.map((item) => (
                <Link key={item.href} href={item.href}>
                  {item.label}
                </Link>
              ))}
            </nav>
          </header>

          <main>{children}</main>

          <footer className="site-footer">
            <span>Peculium on Stellar Testnet</span>
            <Link href="/security">Security model</Link>
            <Link href="/llms.txt">llms.txt</Link>
            <a href="/sitemap.xml">Sitemap</a>
            <a href="/robots.txt">robots.txt</a>
            <a href={contractUrl} target="_blank" rel="noopener noreferrer">
              Contract on Stellar Expert
            </a>
          </footer>
        </div>
      </body>
    </html>
  );
}
