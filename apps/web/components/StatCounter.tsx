"use client";

import { useEffect, useRef, useState } from "react";

type StatCounterProps = {
  value: string;
  unit: string;
  caption: string;
  index: number;
};

// Counts up when the card scrolls into view. Decimal strings are shown as-is
// because intermediate rounding would look wrong; reduced motion jumps straight
// to the final value.
export function StatCounter({ value, unit, caption, index }: StatCounterProps) {
  const ref = useRef<HTMLDivElement>(null);
  const numeric = /^\d+$/.test(value) ? Number(value) : null;
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const node = ref.current;
    if (!node || numeric === null) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    let frame = 0;
    let started = false;

    const run = () => {
      if (started) return;
      started = true;
      const start = performance.now();
      const duration = 950;
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplay(String(Math.round(numeric * eased)));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      setDisplay("0");
      frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          run();
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [numeric, value]);

  return (
    <div ref={ref} className="stat-card" data-reveal style={{ ["--i" as string]: String(index) }}>
      <div className="stat-top">
        <span className="stat-number">{display}</span>
        <span className="stat-unit">{unit}</span>
      </div>
      <p className="stat-caption">{caption}</p>
    </div>
  );
}
