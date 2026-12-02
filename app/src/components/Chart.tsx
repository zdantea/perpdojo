import { useEffect, useRef } from "react";
import type { Candle } from "../prices";
import { fmtPrice } from "../perp";

interface Props {
  candles: Candle[];
  decimals: number;
  /** Horizontal lines: entry (blue) and liquidation (red) prices. */
  entryLine?: number | null;
  liqLine?: number | null;
  color: string;
}

export default function Chart({ candles, decimals, entryLine, liqLine, color }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const dpr = window.devicePixelRatio || 1;
    const W = parent.clientWidth;
    const H = 340;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    if (candles.length < 2) {
      ctx.fillStyle = "#8b93a7";
      ctx.font = "13px system-ui";
      ctx.fillText("Loading market data…", 16, 28);
      return;
    }

    const axisW = 76;
    const plotW = W - axisW;
    let hi = -Infinity;
    let lo = Infinity;
    for (const c of candles) {
      hi = Math.max(hi, c.h);
      lo = Math.min(lo, c.l);
    }
    if (entryLine) { hi = Math.max(hi, entryLine); lo = Math.min(lo, entryLine); }
    // Liquidation line is drawn clamped to the plot edge when far away,
    // so a distant liq price does not squash the candles.
    const pad = (hi - lo) * 0.08 || hi * 0.01;
    hi += pad;
    lo -= pad;
    const y = (p: number) => H - ((p - lo) / (hi - lo)) * H;

    // Grid + price axis
    ctx.font = "11px ui-monospace, monospace";
    const rows = 6;
    for (let i = 0; i <= rows; i++) {
      const p = lo + ((hi - lo) * i) / rows;
      const yy = y(p);
      ctx.strokeStyle = "rgba(139,147,167,0.12)";
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(plotW, yy);
      ctx.stroke();
      ctx.fillStyle = "#8b93a7";
      ctx.fillText(fmtPrice(p, decimals), plotW + 6, yy + 4);
    }

    // Candles
    const step = plotW / candles.length;
    const bodyW = Math.max(1, Math.min(9, step * 0.65));
    candles.forEach((c, i) => {
      const x = i * step + step / 2;
      const up = c.c >= c.o;
      ctx.strokeStyle = up ? "#2ebd85" : "#f6465d";
      ctx.fillStyle = up ? "#2ebd85" : "#f6465d";
      ctx.beginPath();
      ctx.moveTo(x, y(c.h));
      ctx.lineTo(x, y(c.l));
      ctx.stroke();
      const top = y(Math.max(c.o, c.c));
      const bottom = y(Math.min(c.o, c.c));
      ctx.fillRect(x - bodyW / 2, top, bodyW, Math.max(1, bottom - top));
    });

    // Last price line
    const last = candles[candles.length - 1].c;
    ctx.strokeStyle = color;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y(last));
    ctx.lineTo(plotW, y(last));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.fillText(fmtPrice(last, decimals), plotW + 6, y(last) + 4);

    // Entry / liquidation lines
    const drawLine = (p: number, col: string, label: string) => {
      ctx.strokeStyle = col;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y(p));
      ctx.lineTo(plotW, y(p));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col;
      ctx.font = "10px ui-monospace, monospace";
      ctx.fillText(label, 6, y(p) - 4);
      ctx.font = "11px ui-monospace, monospace";
    };
    if (entryLine) drawLine(entryLine, "#5b8cff", "ENTRY");
    if (liqLine) {
      const clamped = Math.max(lo + (hi - lo) * 0.02, Math.min(hi - (hi - lo) * 0.02, liqLine));
      const arrow = liqLine < lo ? "LIQ ↓" : liqLine > hi ? "LIQ ↑" : "LIQ";
      drawLine(clamped, "#f6465d", `${arrow} ${fmtPrice(liqLine, decimals)}`);
    }
  }, [candles, decimals, entryLine, liqLine, color]);

  return (
    <div className="chart-wrap">
      <canvas ref={ref} />
    </div>
  );
}
