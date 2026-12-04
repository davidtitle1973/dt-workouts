// Small dependency-free line chart with a tap/hover tooltip.
import { parseISO } from './program.js';

const W = 340, H = 150, PL = 30, PR = 12, PT = 12, PB = 24;

export function lineChart(el, { series, yMin = 0, yMax = 10, unit = '', ref = null }) {
  const pts = series.flatMap((s) => s.points);
  if (!pts.length) { el.innerHTML = '<p class="muted empty">No data yet.</p>'; return; }
  const xs = pts.map((p) => parseISO(p.x).getTime());
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x1 - x0 < 86400000 * 6) { x0 -= 86400000 * 3; x1 += 86400000 * 3; }
  const sx = (d) => PL + ((parseISO(d).getTime() - x0) / (x1 - x0)) * (W - PL - PR);
  const sy = (v) => PT + (1 - (v - yMin) / (yMax - yMin)) * (H - PT - PB);
  const ticks = niceTicks(yMin, yMax);
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  let svg = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${series.map((s) => s.name).join(', ')} over time">`;
  ticks.forEach((t) => { svg += `<line class="grid" x1="${PL}" x2="${W - PR}" y1="${sy(t)}" y2="${sy(t)}"/><text class="axis" x="${PL - 6}" y="${sy(t) + 3.5}" text-anchor="end">${t}</text>`; });
  svg += `<text class="axis" x="${PL}" y="${H - 6}">${fmtDate(x0)}</text><text class="axis" x="${W - PR}" y="${H - 6}" text-anchor="end">${fmtDate(x1)}</text>`;
  if (ref) svg += `<line class="ref" x1="${PL}" x2="${W - PR}" y1="${sy(ref.y)}" y2="${sy(ref.y)}"/><text class="axis" x="${W - PR}" y="${sy(ref.y) - 4}" text-anchor="end">${ref.label}</text>`;
  series.forEach((s, i) => {
    const p = [...s.points].sort((a, b) => (a.x < b.x ? -1 : 1));
    if (p.length > 1) svg += `<polyline class="series s${i + 1}" points="${p.map((q) => `${sx(q.x).toFixed(1)},${sy(q.y).toFixed(1)}`).join(' ')}"/>`;
    p.forEach((q) => { svg += `<circle class="dot s${i + 1}" cx="${sx(q.x).toFixed(1)}" cy="${sy(q.y).toFixed(1)}" r="4"/>`; });
  });
  svg += `<line class="cross" x1="0" x2="0" y1="${PT}" y2="${H - PB}" visibility="hidden"/>`;
  svg += `<rect class="hit" x="${PL}" y="0" width="${W - PL - PR}" height="${H}" fill="transparent"/></svg>`;
  const legend = series.length > 1 ? `<div class="legend">${series.map((s, i) => `<span><i class="s${i + 1}"></i>${s.name}</span>`).join('')}</div>` : '';
  el.innerHTML = `<div class="chart-wrap">${legend}${svg}<div class="tip-box" hidden></div></div>`;

  // tooltip: nearest date
  const svgEl = el.querySelector('svg');
  const tip = el.querySelector('.tip-box');
  const cross = el.querySelector('.cross');
  const dates = [...new Set(pts.map((p) => p.x))].sort();
  const show = (evt) => {
    const r = svgEl.getBoundingClientRect();
    const cx = ((evt.clientX - r.left) / r.width) * W;
    let best = dates[0];
    for (const d of dates) if (Math.abs(sx(d) - cx) < Math.abs(sx(best) - cx)) best = d;
    const x = sx(best);
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    const rows = series.map((s, i) => { const q = s.points.find((p) => p.x === best); return q ? `<div><i class="s${i + 1}"></i>${s.name}: <b>${Math.round(q.y * 10) / 10}${unit}</b></div>` : ''; }).join('');
    tip.innerHTML = `<div class="muted">${fmtDate(parseISO(best).getTime())}</div>${rows}`;
    tip.hidden = false;
    const left = (x / W) * r.width;
    tip.style.left = `${Math.min(Math.max(left - 60, 0), r.width - 130)}px`;
  };
  svgEl.addEventListener('pointermove', show);
  svgEl.addEventListener('pointerdown', show);
  svgEl.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
}

function niceTicks(a, b) {
  const span = b - a;
  const step = span <= 10 ? (span <= 5 ? 1 : 2) : span <= 30 ? 5 : span <= 60 ? 10 : 20;
  const out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(v);
  return out.length > 7 ? out.filter((_, i) => i % 2 === 0) : out;
}
