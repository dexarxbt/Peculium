import { ImageResponse } from "next/og";

export const alt =
  "Peculium - delegated agent policy wallet on Stellar Testnet. Allowlisted transfers, per-tx and daily caps, enforced in __check_auth.";

export const size = { width: 1200, height: 630 };

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "#fafafa",
          color: "#0a0a0a",
          border: "16px solid #0a0a0a",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, letterSpacing: 3 }}>
          <span>PECULIUM</span>
          <span>STELLAR TESTNET</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 82, fontWeight: 700, lineHeight: 1.05, letterSpacing: -3 }}>
            Delegated agent policy wallet
          </div>
          <div style={{ marginTop: 22, fontSize: 30, color: "#404040" }}>
            Allowlisted transfers. Per-tx and daily caps. Enforced in __check_auth.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#404040" }}>
          <span>Read-only dashboard: live policy state, transactions, blocked attacks</span>
        </div>
      </div>
    ),
    size,
  );
}
