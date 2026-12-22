"use client";

import { useEffect, useRef, useState } from "react";

type LedgerTapeProps = {
  capLabel: string;
  tokenCode: string;
};

type TapeItem = {
  slot: number;
  amount: number;
  active?: boolean;
};

type Readout = {
  tone: "approved" | "rejected";
  text: string;
};

type HitBox = {
  key: string;
  amount: number;
  over: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  depth: number;
};

type ProjectedPoint = {
  x: number;
  y: number;
  depth: number;
};

type BlockRender = {
  item: TapeItem;
  key: string;
  x: number;
  height: number;
  over: boolean;
  lift: number;
  alpha: number;
  depth: number;
  visibleTop: number;
};

const CAP_AMOUNT = 5;
const CAP_HEIGHT = 2.35;
const BLOCK_WIDTH = 1.05;
const BLOCK_DEPTH = 1;
const CAP_THICKNESS = 0.22;
const RAIL_HALF_X = 13;
const RAIL_HALF_Z = 1.35;
const PLANE_HALF_Z = 1.08;
const SPACING = 2.3;
const TICK_SPACING = SPACING / 2;
const ITEMS: TapeItem[] = [
  { slot: 0, amount: 3 },
  { slot: 1, amount: 6 },
  { slot: 2, amount: 4 },
  { slot: 3, amount: 2 },
  { slot: 4, amount: 8 },
  { slot: 5, amount: 4, active: true },
  { slot: 6, amount: 3 },
  { slot: 7, amount: 7 },
  { slot: 8, amount: 2 },
  { slot: 9, amount: 4 },
];
const ITEM_COUNT = ITEMS.length;
const PERIOD = ITEM_COUNT * SPACING;
const HALF_PERIOD = PERIOD / 2;
const SPEED = 1.15;
const CLIP_X = 1.2;
const CLIP_SPAN = 1.4;
const YAW = -0.16;
const PITCH = 0.4;

const COLORS = {
  railTop: "#EBE9E4",
  railFront: "#E1DDD5",
  railEdge: "#D3CFC7",
  front: "#111110",
  left: "#1F1F1D",
  top: "#2E2E2A",
  mintTop: "#C9FFF0",
  mintFront: "#A6F5E1",
  mintLeft: "#8BE5CF",
  crimson: "#FF0033",
  approvedOutline: "#C9FFF0",
};

function wrap(value: number): number {
  return ((((value + HALF_PERIOD) % PERIOD) + PERIOD) % PERIOD) - HALF_PERIOD;
}

export function LedgerTape({ capLabel, tokenCode }: LedgerTapeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [readout, setReadout] = useState<Readout | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ctx: CanvasRenderingContext2D = context;
    const rootEl: HTMLDivElement = root;
    const canvasEl: HTMLCanvasElement = canvas;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = media.matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let offset = 0.9;
    let elapsed = 0;
    let last = 0;
    let hoverKey: string | null = null;
    let paused = false;
    let raf = 0;
    let hitBoxes: HitBox[] = [];

    function draw() {
      if (width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      const scale = Math.min(width / 14, height / 4.7);
      const cx = width / 2;
      const baseY = height * 0.84;
      const cosY = Math.cos(YAW);
      const sinY = Math.sin(YAW);
      const cosP = Math.cos(PITCH);
      const sinP = Math.sin(PITCH);

      const project = (x: number, y: number, z: number): ProjectedPoint => {
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;
        const up = y * cosP - z1 * sinP;
        const depth = z1 * cosP + y * sinP;
        const persp = 1 / (1 - depth * 0.028);
        return { x: cx + x1 * scale * persp, y: baseY - up * scale * persp, depth };
      };

      const fillPoly = (points: ProjectedPoint[], color: string) => {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };

      const strokePoly = (points: ProjectedPoint[], color: string, lineWidth: number) => {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
        ctx.closePath();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      };

      const prismFaces = (x: number, y0: number, y1: number) => {
        const xL = x - BLOCK_WIDTH / 2;
        const xR = x + BLOCK_WIDTH / 2;
        const zF = BLOCK_DEPTH / 2;
        const zB = -BLOCK_DEPTH / 2;
        return {
          left: [project(xL, y0, zB), project(xL, y1, zB), project(xL, y1, zF), project(xL, y0, zF)],
          front: [project(xL, y0, zF), project(xL, y1, zF), project(xR, y1, zF), project(xR, y0, zF)],
          top: [project(xL, y1, zF), project(xR, y1, zF), project(xR, y1, zB), project(xL, y1, zB)],
        };
      };

      const drawPrism = (x: number, y0: number, y1: number, front: string, left: string, top: string | null) => {
        const faces = prismFaces(x, y0, y1);
        fillPoly(faces.left, left);
        fillPoly(faces.front, front);
        if (top) fillPoly(faces.top, top);
      };

      // Stone ledger rail with moving grid ticks.
      const railFrontL = project(-RAIL_HALF_X, 0, RAIL_HALF_Z);
      const railFrontR = project(RAIL_HALF_X, 0, RAIL_HALF_Z);
      const railBackR = project(RAIL_HALF_X, 0, -RAIL_HALF_Z);
      const railBackL = project(-RAIL_HALF_X, 0, -RAIL_HALF_Z);
      fillPoly([railFrontL, railFrontR, railBackR, railBackL], COLORS.railTop);
      strokePoly([railFrontL, railFrontR, railBackR, railBackL], COLORS.railEdge, 1);

      const railBottomL = project(-RAIL_HALF_X, -0.16, RAIL_HALF_Z);
      const railBottomR = project(RAIL_HALF_X, -0.16, RAIL_HALF_Z);
      fillPoly([railFrontL, railFrontR, railBottomR, railBottomL], COLORS.railFront);
      strokePoly([railFrontL, railFrontR, railBottomR, railBottomL], COLORS.railEdge, 1);

      const tickOffset = ((offset % TICK_SPACING) + TICK_SPACING) % TICK_SPACING;
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLORS.railEdge;
      for (let k = -12; k <= 12; k += 1) {
        const tickX = k * TICK_SPACING - tickOffset;
        if (tickX < -RAIL_HALF_X || tickX > RAIL_HALF_X) continue;
        const a = project(tickX, 0.01, -RAIL_HALF_Z);
        const b = project(tickX, 0.01, RAIL_HALF_Z);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      const centerA = project(-RAIL_HALF_X, 0.01, 0);
      const centerB = project(RAIL_HALF_X, 0.01, 0);
      ctx.beginPath();
      ctx.moveTo(centerA.x, centerA.y);
      ctx.lineTo(centerB.x, centerB.y);
      ctx.stroke();

      const blocks: BlockRender[] = ITEMS.map((item) => {
        const baseX = -HALF_PERIOD + item.slot * SPACING;
        const x = wrap(baseX - offset);
        const height = (item.amount / CAP_AMOUNT) * CAP_HEIGHT;
        const over = item.amount > CAP_AMOUNT;
        const progress = over ? Math.min(1, Math.max(0, (CLIP_X - x) / CLIP_SPAN)) : 0;
        const lift = progress * 0.65;
        const alpha = 1 - progress * progress * (3 - 2 * progress);
        const visibleTop = over && alpha > 0.02 ? height + lift : Math.min(height, CAP_HEIGHT);
        return {
          item,
          key: `${item.slot}-${item.amount}`,
          x,
          height,
          over,
          lift,
          alpha,
          depth: project(x, 1, 0).depth,
          visibleTop,
        };
      }).sort((a, b) => a.depth - b.depth);

      const hits: HitBox[] = [];
      let hoverFront: ProjectedPoint[] | null = null;
      let hoverTop: ProjectedPoint[] | null = null;
      let hoverOver = false;
      const pulse = reduced ? 1 : 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(elapsed * 2.4));

      for (const block of blocks) {
        const baseTop = block.over ? CAP_HEIGHT : block.height;
        if (block.item.active) {
          const capBase = block.height - CAP_THICKNESS;
          drawPrism(block.x, 0, capBase, COLORS.front, COLORS.left, null);
          ctx.globalAlpha = pulse;
          drawPrism(block.x, capBase, block.height, COLORS.mintFront, COLORS.mintLeft, COLORS.mintTop);
          ctx.globalAlpha = 1;
        } else {
          drawPrism(block.x, 0, baseTop, COLORS.front, COLORS.left, block.over ? null : COLORS.top);
        }

        const xL = block.x - BLOCK_WIDTH / 2;
        const xR = block.x + BLOCK_WIDTH / 2;
        const zF = BLOCK_DEPTH / 2;
        const zB = -BLOCK_DEPTH / 2;
        const corners = [
          project(xL, block.visibleTop, zF),
          project(xR, block.visibleTop, zF),
          project(xR, 0, zF),
          project(xL, 0, zF),
          project(xL, block.visibleTop, zB),
          project(xR, block.visibleTop, zB),
        ];
        const xs = corners.map((point) => point.x);
        const ys = corners.map((point) => point.y);
        hits.push({
          key: block.key,
          amount: block.item.amount,
          over: block.over,
          x0: Math.min(...xs) - 4,
          x1: Math.max(...xs) + 4,
          y0: Math.min(...ys) - 4,
          y1: Math.max(...ys) + 4,
          depth: block.depth,
        });

        if (block.key === hoverKey) {
          const outline = prismFaces(block.x, 0, block.over ? CAP_HEIGHT : block.height);
          hoverFront = outline.front;
          hoverTop = outline.top;
          hoverOver = block.over;
        }
      }

      // Crimson per-tx cap plane sitting at ceiling height across the track.
      const planeBackL = project(-RAIL_HALF_X, CAP_HEIGHT, -PLANE_HALF_Z);
      const planeBackR = project(RAIL_HALF_X, CAP_HEIGHT, -PLANE_HALF_Z);
      const planeFrontR = project(RAIL_HALF_X, CAP_HEIGHT, PLANE_HALF_Z);
      const planeFrontL = project(-RAIL_HALF_X, CAP_HEIGHT, PLANE_HALF_Z);
      fillPoly([planeBackL, planeBackR, planeFrontR, planeFrontL], "rgba(255, 0, 51, 0.10)");

      ctx.strokeStyle = "rgba(255, 0, 51, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(planeBackL.x, planeBackL.y);
      ctx.lineTo(planeBackR.x, planeBackR.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(planeBackL.x, planeBackL.y);
      ctx.lineTo(planeFrontL.x, planeFrontL.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(planeBackR.x, planeBackR.y);
      ctx.lineTo(planeFrontR.x, planeFrontR.y);
      ctx.stroke();

      ctx.strokeStyle = COLORS.crimson;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(planeFrontL.x, planeFrontL.y);
      ctx.lineTo(planeFrontR.x, planeFrontR.y);
      ctx.stroke();

      // Overshoot segments above the ceiling turn crimson and separate as they pass the cap gate.
      for (const block of blocks) {
        if (!block.over) continue;
        const cutL = project(block.x - BLOCK_WIDTH / 2, CAP_HEIGHT, BLOCK_DEPTH / 2);
        const cutR = project(block.x + BLOCK_WIDTH / 2, CAP_HEIGHT, BLOCK_DEPTH / 2);
        ctx.strokeStyle = "rgba(255, 0, 51, 0.85)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cutL.x, cutL.y);
        ctx.lineTo(cutR.x, cutR.y);
        ctx.stroke();

        if (block.alpha > 0.02) {
          const faces = prismFaces(block.x, CAP_HEIGHT + 0.05 + block.lift, block.height + block.lift);
          ctx.globalAlpha = block.alpha;
          fillPoly(faces.left, "rgba(255, 0, 51, 0.36)");
          fillPoly(faces.front, "rgba(255, 0, 51, 0.52)");
          fillPoly(faces.top, "rgba(255, 0, 51, 0.70)");
          strokePoly(faces.front, "rgba(255, 0, 51, 0.95)", 1);
          strokePoly(faces.top, "rgba(255, 0, 51, 0.95)", 1);
          ctx.globalAlpha = 1;
        }
      }

      if (hoverFront && hoverTop) {
        const outline = hoverOver ? COLORS.crimson : COLORS.approvedOutline;
        strokePoly(hoverFront, outline, 1.5);
        strokePoly(hoverTop, outline, 1.5);
      }

      hitBoxes = hits;
    }

    const pointerLeave = () => {
      paused = false;
      hoverKey = null;
      setReadout(null);
      last = performance.now();
      if (reduced) draw();
    };

    const pointerMove = (event: PointerEvent) => {
      const rect = rootEl.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      paused = true;

      let match: HitBox | null = null;
      for (const box of hitBoxes) {
        if (mx >= box.x0 && mx <= box.x1 && my >= box.y0 && my <= box.y1) {
          if (!match || box.depth > match.depth) match = box;
        }
      }

      const nextKey = match ? match.key : null;
      if (nextKey !== hoverKey) {
        hoverKey = nextKey;
        if (match) {
          setReadout(
            match.over
              ? { tone: "rejected", text: "Rejected over per-tx cap" }
              : { tone: "approved", text: `Approved ${match.amount} ${tokenCode}` },
          );
        } else {
          setReadout(null);
        }
      }
      if (reduced) draw();
    };

    function tick(now: number) {
      if (!paused) {
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        elapsed += dt;
        offset = (offset + dt * SPEED) % PERIOD;
      } else {
        last = now;
      }
      draw();
      raf = requestAnimationFrame(tick);
    }

    function resize() {
      const nextWidth = rootEl.clientWidth;
      const nextHeight = rootEl.clientHeight;
      if (nextWidth <= 0 || nextHeight <= 0) return;
      width = nextWidth;
      height = nextHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasEl.width = Math.round(width * dpr);
      canvasEl.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function applyMotion() {
      reduced = media.matches;
      cancelAnimationFrame(raf);
      raf = 0;
      if (reduced) {
        draw();
      } else {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    }

    const observer = new ResizeObserver(resize);
    observer.observe(rootEl);
    resize();
    rootEl.addEventListener("pointermove", pointerMove);
    rootEl.addEventListener("pointerleave", pointerLeave);
    rootEl.addEventListener("pointercancel", pointerLeave);
    media.addEventListener("change", applyMotion);
    applyMotion();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      rootEl.removeEventListener("pointermove", pointerMove);
      rootEl.removeEventListener("pointerleave", pointerLeave);
      rootEl.removeEventListener("pointercancel", pointerLeave);
      media.removeEventListener("change", applyMotion);
    };
  }, [tokenCode]);

  return (
    <div className="ledger-tape" ref={rootRef}>
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="ledger-tape-overlay">
        <span className="ledger-tape-label">Bounded ledger tape</span>
        <span className={`ledger-tape-readout${readout ? ` is-${readout.tone}` : ""}`}>
          {readout ? readout.text : `Per-tx cap ${capLabel}`}
        </span>
      </div>
    </div>
  );
}
