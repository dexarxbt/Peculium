import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { DM_Mono, Instrument_Sans, Newsreader } from "next/font/google";
import { LogoMark } from "@/components/LogoMark";
import { MotionObserver } from "@/components/MotionObserver";
import { SiteHeader } from "@/components/SiteHeader";
import { loadDeployment } from "@/lib/deployments";
import {
  githubContract,
  githubDemo,
  githubReadme,
  githubRepo,
  gscVerification,
  siteDescription,
  siteName,
  siteUrl,
} from "@/lib/site";
import "./globals.css";

const serif = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const sans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

const shareTitle = "Peculium - Bounded AI wallets enforced at the account layer";
const shareDescription =
  "Peculium is a delegated agent policy wallet on Stellar Testnet. Soroban __check_auth enforces per-tx caps, daily spend limits, and allowlists before funds move.";
const shareAlt = "Peculium octagonal P mark beside the headline Bounded AI wallets enforced at the account layer";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: shareTitle,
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
    title: shareTitle,
    description: shareDescription,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: shareAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: shareTitle,
    description: shareDescription,
    images: ["/og-image.png"],
  },
  verification: gscVerification ? { google: gscVerification } : undefined,
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ede9e5",
  colorScheme: "light",
};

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
      description: shareDescription,
      isAccessibleForFree: true,
    },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const deployment = loadDeployment();
  const contractUrl =
    deployment.explorer.contract ?? `${deployment.explorerBaseUrl}/contract/${deployment.contractId}`;

  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <head>
        <script
          type="application/ld+json"
          // Prevents a closing tag inside a string from ending the script early.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
        />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>

        <SiteHeader
          config={{
            contractId: deployment.contractId,
            explorerContractUrl: contractUrl,
            rpcUrl: deployment.rpcUrl,
            tokenCode: deployment.token.code,
            decimals: deployment.token.decimals,
            githubReadme,
            githubDemo,
            githubContract,
          }}
        />

        <main id="main">{children}</main>

        <footer className="site-footer">
          <div className="container footer-inner">
            <div className="footer-brand">
              <Link href="/" className="footer-lockup" aria-label="Peculium home">
                <LogoMark className="footer-mark" />
                <span>Peculium</span>
              </Link>
              <p className="footer-note">Delegated agent policy wallet on Stellar Testnet</p>
            </div>

            <div className="footer-cols">
              <div className="footer-col">
                <p className="footer-heading">Protocol</p>
                <Link href="/#policy" className="footer-link">
                  Policy
                </Link>
                <Link href="/#architecture" className="footer-link">
                  Architecture
                </Link>
                <Link href="/security" className="footer-link">
                  Security model
                </Link>
              </div>
              <div className="footer-col">
                <p className="footer-heading">Verify</p>
                <Link href="/#transactions" className="footer-link">
                  Live transactions
                </Link>
                <Link href="/#proofs" className="footer-link">
                  Rejection proofs
                </Link>
                <a href={githubDemo} className="footer-link" target="_blank" rel="noopener noreferrer">
                  Demo script
                </a>
              </div>
              <div className="footer-col">
                <p className="footer-heading">Connect</p>
                <a href={githubRepo} className="footer-link" target="_blank" rel="noopener noreferrer">
                  GitHub
                </a>
                <a href={contractUrl} className="footer-link" target="_blank" rel="noopener noreferrer">
                  Stellar Expert
                </a>
                <a href="/llms.txt" className="footer-link">
                  llms.txt
                </a>
              </div>
            </div>
          </div>

          <div className="container footer-legal">
            <span>© 2026 Peculium</span>
            <span>MIT License</span>
            <span>Stellar Testnet</span>
          </div>
        </footer>

        <MotionObserver />
      </body>
    </html>
  );
}
