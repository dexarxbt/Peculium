"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { InspectModal } from "@/components/InspectModal";
import { LogoMark } from "@/components/LogoMark";
import { shortHash } from "@/lib/format";

type HeaderConfig = {
  contractId: string;
  explorerContractUrl: string;
  rpcUrl: string;
  tokenCode: string;
  decimals: number;
  githubReadme: string;
  githubDemo: string;
  githubContract: string;
};

type SiteHeaderProps = {
  config: HeaderConfig;
};

type MenuId = "verify" | "resources" | null;

export function SiteHeader({ config }: SiteHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState<MenuId>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onPointer = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen]);

  const closeInspect = useCallback(() => setInspectOpen(false), []);
  const openInspect = () => {
    setMenu(null);
    setDrawerOpen(false);
    setInspectOpen(true);
  };

  const verifyLinks = [
    { href: "/#transactions", label: "Live Transactions" },
    { href: "/#proofs", label: "Rejection Proofs" },
  ];
  const resourceLinks = [
    { href: config.githubReadme, label: "README", external: true },
    { href: config.githubDemo, label: "Demo Script", external: true },
    { href: config.githubContract, label: "Contract Source", external: true },
  ];

  return (
    <>
      <a
        className="announcement"
        href={config.explorerContractUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        Deployed on Stellar Testnet Contract {config.contractId}
      </a>

      <header className={`site-header${scrolled ? " is-scrolled" : ""}`}>
        <div className="nav-row">
          <div className="nav-pill" ref={navRef}>
            <Link href="/" className="brand" aria-label="Peculium home">
              <LogoMark className="brand-mark" />
              <span>Peculium</span>
            </Link>

            <div className="nav-center">
              <Link href="/#policy" className="nav-link" onClick={() => setMenu(null)}>
                Policy
              </Link>
              <Link href="/security" className="nav-link" onClick={() => setMenu(null)}>
                Security
              </Link>
              <Link href="/#architecture" className="nav-link" onClick={() => setMenu(null)}>
                Architecture
              </Link>

              <div className={`nav-dropdown${menu === "verify" ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="nav-link nav-dropdown-trigger"
                  aria-expanded={menu === "verify"}
                  aria-haspopup="true"
                  onClick={() => setMenu(menu === "verify" ? null : "verify")}
                >
                  Verify
                  <span className="chevron" aria-hidden="true" />
                </button>
                <div className="nav-dropdown-menu" role="menu" aria-label="Verify">
                  {verifyLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      role="menuitem"
                      className="nav-dropdown-link"
                      onClick={() => setMenu(null)}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className={`nav-dropdown${menu === "resources" ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="nav-link nav-dropdown-trigger"
                  aria-expanded={menu === "resources"}
                  aria-haspopup="true"
                  onClick={() => setMenu(menu === "resources" ? null : "resources")}
                >
                  Resources
                  <span className="chevron" aria-hidden="true" />
                </button>
                <div className="nav-dropdown-menu" role="menu" aria-label="Resources">
                  {resourceLinks.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      role="menuitem"
                      className="nav-dropdown-link"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenu(null)}
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>

            <div className="nav-actions">
              <button type="button" className="nav-cta" onClick={openInspect}>
                Inspect Live State
              </button>
              <button
                type="button"
                className="menu-trigger"
                aria-expanded={drawerOpen}
                aria-controls="mobile-drawer"
                onClick={() => setDrawerOpen(true)}
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      </header>

      <div
        id="mobile-drawer"
        className={`mobile-drawer${drawerOpen ? " is-open" : ""}`}
        aria-hidden={!drawerOpen}
      >
        <div className="drawer-top">
          <Link href="/" className="brand drawer-brand" onClick={() => setDrawerOpen(false)}>
            <LogoMark className="brand-mark" />
            <span>Peculium</span>
          </Link>
          <button type="button" className="menu-trigger is-close" onClick={() => setDrawerOpen(false)}>
            Close
          </button>
        </div>
        <nav className="drawer-nav" aria-label="Mobile">
          <Link href="/#policy" className="drawer-link" onClick={() => setDrawerOpen(false)}>
            Policy
          </Link>
          <Link href="/security" className="drawer-link" onClick={() => setDrawerOpen(false)}>
            Security
          </Link>
          <Link href="/#architecture" className="drawer-link" onClick={() => setDrawerOpen(false)}>
            Architecture
          </Link>
          <p className="drawer-label">Verify</p>
          {verifyLinks.map((link) => (
            <Link key={link.href} href={link.href} className="drawer-sublink" onClick={() => setDrawerOpen(false)}>
              {link.label}
            </Link>
          ))}
          <p className="drawer-label">Resources</p>
          {resourceLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="drawer-sublink"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setDrawerOpen(false)}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <button type="button" className="btn btn-light drawer-cta" onClick={openInspect}>
          Inspect Live State
        </button>
        <p className="drawer-contract">Contract {shortHash(config.contractId)}</p>
      </div>

      {inspectOpen ? (
        <InspectModal
          onClose={closeInspect}
          config={{
            rpcUrl: config.rpcUrl,
            tokenCode: config.tokenCode,
            decimals: config.decimals,
          }}
        />
      ) : null}
    </>
  );
}
