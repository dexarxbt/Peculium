export function formatAmount(units: bigint, decimals: number, code: string): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = (abs % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const amount = frac.length > 0 ? `${grouped}.${frac}` : grouped;
  return `${negative ? "-" : ""}${amount} ${code}`;
}

export function shortHash(hash: string): string {
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

export function percent(spent: bigint, cap: bigint): string {
  if (cap <= 0n) return "0.00";
  // Two decimal places, computed in integer math so large i128 values never
  // pass through floating point.
  const basisPoints = (spent * 10_000n) / cap;
  const whole = basisPoints / 100n;
  const frac = (basisPoints % 100n).toString().padStart(2, "0");
  return `${whole}.${frac}`;
}

export function meterWidth(spent: bigint, cap: bigint): string {
  if (cap <= 0n || spent <= 0n) return "0%";
  if (spent >= cap) return "100%";
  const basisPoints = Number((spent * 10_000n) / cap);
  return `${basisPoints / 100}%`;
}
