// Parametric stick-figure renderer.
// Angles are absolute, in degrees: 0 = pointing down, 90 = forward (right), 180 = up, -90 = back (left).
// A pose gives the hip position and torso angle; limbs are given either as angles or as an
// IK target (ankle/hand position), so feet can stay planted while the body moves.

export const GROUND = 152;
const LEN = { torso: 40, neck: 5, head: 8, thigh: 30, shin: 29, foot: 9, upper: 21, fore: 19 };

const rad = (a) => (a * Math.PI) / 180;
const vec = (a, l) => [Math.sin(rad(a)) * l, Math.cos(rad(a)) * l];
const add = (p, v) => [p[0] + v[0], p[1] + v[1]];
const angleOf = (dx, dy) => (Math.atan2(dx, dy) * 180) / Math.PI;

const PREFS = {
  fwd: (a, b) => (a[0] >= b[0] ? a : b),
  back: (a, b) => (a[0] <= b[0] ? a : b),
  up: (a, b) => (a[1] <= b[1] ? a : b),
  down: (a, b) => (a[1] >= b[1] ? a : b),
};

function ik(base, target, l1, l2, pref = 'fwd') {
  const dx = target[0] - base[0];
  const dy = target[1] - base[1];
  let d = Math.hypot(dx, dy);
  const max = (l1 + l2) * 0.9995;
  const min = Math.abs(l1 - l2) + 0.5;
  d = Math.max(min, Math.min(max, d));
  const a0 = angleOf(dx, dy);
  const b = (Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)) * 180) / Math.PI;
  const j1 = add(base, vec(a0 + b, l1));
  const j2 = add(base, vec(a0 - b, l1));
  const joint = (PREFS[pref] || PREFS.fwd)(j1, j2);
  const a1 = angleOf(joint[0] - base[0], joint[1] - base[1]);
  const end = add(joint, vec(angleOf(target[0] - joint[0], target[1] - joint[1]), l2));
  const a2 = angleOf(end[0] - joint[0], end[1] - joint[1]);
  return { joint, end, a1, a2 };
}

function limb(base, p, keyU, keyL, keyT, keyPref, l1, l2, defPref) {
  if (p[keyT]) {
    const r = ik(base, p[keyT], l1, l2, p[keyPref] || defPref);
    return { mid: r.joint, end: r.end, a2: r.a2 };
  }
  const mid = add(base, vec(p[keyU] ?? 0, l1));
  const end = add(mid, vec(p[keyL] ?? 0, l2));
  return { mid, end, a2: p[keyL] ?? 0 };
}

// Solve a pose to joint positions.
export function solve(p) {
  const front = p.view === 'front';
  const hip = p.hip || [100, 90];
  const t = p.t ?? 180;
  const shoulderC = add(hip, vec(t, LEN.torso));
  const headC = add(shoulderC, vec(t + (p.hd || 0), LEN.neck + LEN.head));
  const so = front ? 9 : 0; // shoulder half width in front view
  const ho = front ? 6 : 0;
  const sN = [shoulderC[0] - so, shoulderC[1]];
  const sF = [shoulderC[0] + so, shoulderC[1]];
  const hN = [hip[0] - ho, hip[1]];
  const hF = [hip[0] + ho, hip[1]];
  const legN = limb(hN, p, 'nT', 'nS', 'nA', 'nK', LEN.thigh, LEN.shin, 'fwd');
  const legF = limb(hF, p, 'fT', 'fS', 'fA', 'fK', LEN.thigh, LEN.shin, 'fwd');
  const armN = limb(sN, p, 'nU', 'nF', 'nH', 'nE', LEN.upper, LEN.fore, 'back');
  const armF = limb(sF, p, 'fU', 'fF', 'fH', 'fE', LEN.upper, LEN.fore, 'back');
  const footA = (leg, key) => {
    if (front) return add(leg.end, [key === 'n' ? -5 : 5, 0]);
    return add(leg.end, vec((p[key + 'Ft'] ?? leg.a2 + 90), LEN.foot));
  };
  return {
    front, hip, shoulderC, headC, sN, sF, hN, hF,
    nKnee: legN.mid, nAnk: legN.end, nToe: footA(legN, 'n'),
    fKnee: legF.mid, fAnk: legF.end, fToe: footA(legF, 'f'),
    nElb: armN.mid, nHand: armN.end, fElb: armF.mid, fHand: armF.end,
  };
}

const lerp = (a, b, k) => a + (b - a) * k;
function lerpPose(a, b, k) {
  const out = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    const va = a[key] ?? b[key];
    const vb = b[key] ?? a[key];
    if (Array.isArray(va) && Array.isArray(vb)) out[key] = [lerp(va[0], vb[0], k), lerp(va[1], vb[1], k)];
    else if (typeof va === 'number' && typeof vb === 'number') out[key] = lerp(va, vb, k);
    else out[key] = k < 0.5 ? va : vb;
  }
  return out;
}

const f = (n) => n.toFixed(1);
const line = (a, b, cls) => `<line class="${cls}" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
const poly = (pts, cls) => `<polyline class="${cls}" points="${pts.map((p) => f(p[0]) + ',' + f(p[1])).join(' ')}"/>`;

function jointOf(j, key) {
  return { nH: j.nHand, fH: j.fHand, nA: j.nAnk, fA: j.fAnk, nK: j.nKnee, fK: j.fKnee, hip: j.hip, sh: j.shoulderC }[key];
}

function dumbbell(c, angle = 0) {
  const r = rad(angle);
  const dx = Math.cos(r) * 7, dy = Math.sin(r) * 7;
  return `<g class="db"><line x1="${f(c[0] - dx)}" y1="${f(c[1] - dy)}" x2="${f(c[0] + dx)}" y2="${f(c[1] + dy)}"/>` +
    `<circle cx="${f(c[0] - dx)}" cy="${f(c[1] - dy)}" r="3.4"/><circle cx="${f(c[0] + dx)}" cy="${f(c[1] + dy)}" r="3.4"/></g>`;
}

function propsSvg(props, j, layer) {
  let s = '';
  for (const pr of props || []) {
    const front = pr.t === 'db' || pr.t === 'band' || pr.t === 'loop';
    if ((layer === 'front') !== front) continue;
    switch (pr.t) {
      case 'mat':
        s += `<rect class="mat" x="${pr.x ?? 14}" y="${GROUND - 1}" width="${pr.w ?? 172}" height="4" rx="2"/>`;
        break;
      case 'wall':
        s += `<line class="wall" x1="${pr.x}" y1="18" x2="${pr.x}" y2="${GROUND}"/>`;
        break;
      case 'chair': {
        const x = pr.x, y = pr.y ?? 121, w = 28;
        const bx = pr.flip ? x + w : x;
        s += `<g class="prop"><line x1="${x}" y1="${y}" x2="${x + w}" y2="${y}"/><line x1="${x + 2}" y1="${y}" x2="${x + 2}" y2="${GROUND}"/>` +
          `<line x1="${x + w - 2}" y1="${y}" x2="${x + w - 2}" y2="${GROUND}"/>` +
          (pr.noBack ? '' : `<line x1="${bx}" y1="${y}" x2="${bx}" y2="${y - 36}"/>`) + '</g>';
        break;
      }
      case 'table': {
        const x = pr.x, y = pr.y ?? 125, w = pr.w ?? 44;
        s += `<g class="prop"><line x1="${x}" y1="${y}" x2="${x + w}" y2="${y}"/><line x1="${x + 4}" y1="${y}" x2="${x + 4}" y2="${GROUND}"/><line x1="${x + w - 4}" y1="${y}" x2="${x + w - 4}" y2="${GROUND}"/></g>`;
        break;
      }
      case 'step': {
        const h = pr.h ?? 14;
        s += `<rect class="prop-fill" x="${pr.x}" y="${GROUND - h}" width="${pr.w ?? 40}" height="${h}" rx="2"/>`;
        break;
      }
      case 'roller': {
        const c = pr.j ? add(jointOf(j, pr.j), pr.off || [0, 0]) : pr.at;
        s += `<circle class="roller" cx="${f(c[0])}" cy="${f(c[1])}" r="${pr.r ?? 8}"/>`;
        break;
      }
      case 'anchor':
        s += `<g class="prop"><line x1="${pr.at[0]}" y1="${pr.at[1] - 4}" x2="${pr.at[0]}" y2="${GROUND}"/><circle cx="${pr.at[0]}" cy="${pr.at[1]}" r="2.5"/></g>`;
        break;
      case 'bike': {
        s += `<g class="prop"><circle cx="146" cy="130" r="17"/><line x1="92" y1="106" x2="118" y2="138"/>` +
          `<line x1="118" y1="138" x2="146" y2="130"/><line x1="146" y1="130" x2="138" y2="88"/><line x1="132" y1="88" x2="142" y2="88"/>` +
          `<line x1="84" y1="105" x2="100" y2="105"/><line x1="70" y1="${GROUND}" x2="160" y2="${GROUND}"/>` +
          `<line x1="96" y1="${GROUND}" x2="92" y2="106"/><circle cx="118" cy="138" r="2"/></g>`;
        break;
      }
      case 'db': {
        const c = jointOf(j, pr.at);
        s += dumbbell(c, pr.a ?? 0);
        break;
      }
      case 'band': {
        const a = jointOf(j, pr.from);
        const b = typeof pr.to === 'string' ? jointOf(j, pr.to) : pr.to;
        s += `<line class="band" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
        break;
      }
      case 'loop': {
        // mini band around both legs (above knees)
        const a = jointOf(j, 'nK'), b = jointOf(j, 'fK');
        const pa = [lerp(j.hN[0], a[0], 0.8), lerp(j.hN[1], a[1], 0.8)];
        const pb = [lerp(j.hF[0], b[0], 0.8), lerp(j.hF[1], b[1], 0.8)];
        s += `<line class="band" x1="${f(pa[0])}" y1="${f(pa[1])}" x2="${f(pb[0])}" y2="${f(pb[1])}"/>`;
        break;
      }
    }
  }
  return s;
}

export function renderPose(p, props, hl) {
  const j = solve(p);
  const near = (side) => (hl === side ? 'limb hl' : 'limb');
  let s = propsSvg(props, j, 'back');
  // far limbs first (lighter)
  s += poly([j.hF, j.fKnee, j.fAnk, j.fToe], hl === 'F' ? 'limb far hl' : 'limb far');
  s += poly([j.sF, j.fElb, j.fHand], 'limb far');
  if (j.front) s += line(j.hN, j.hF, 'limb') + line(j.sN, j.sF, 'limb');
  s += line(j.hip, j.shoulderC, 'limb torso');
  s += `<circle class="head" cx="${f(j.headC[0])}" cy="${f(j.headC[1])}" r="${LEN.head}"/>`;
  s += poly([j.hN, j.nKnee, j.nAnk, j.nToe], near('N'));
  s += poly([j.sN, j.nElb, j.nHand], 'limb');
  s += propsSvg(props, j, 'front');
  return s;
}

const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * k);

// Pose at time fraction u (0..1) through the frame list.
export function poseAt(ex, u) {
  const fr = ex.frames;
  if (fr.length === 1) return fr[0];
  if (ex.loop) {
    const n = fr.length;
    const x = u * n;
    const i = Math.floor(x) % n;
    return lerpPose(fr[i], fr[(i + 1) % n], x - Math.floor(x));
  }
  // ping-pong with a short hold at each end
  const seq = fr.concat(fr.slice(1, -1).reverse());
  const n = seq.length;
  const x = u * n;
  const i = Math.floor(x) % n;
  let k = x - Math.floor(x);
  const hold = ex.hold ?? 0.18;
  k = k < hold ? 0 : (k - hold) / (1 - hold);
  return lerpPose(seq[i], seq[(i + 1) % n], ease(k));
}

export function svgFor(ex, u = 0) {
  const p = poseAt(ex, u);
  return renderPose(p, typeof ex.props === 'function' ? ex.props(p) : ex.props, ex.hl);
}

export function staticSvg(ex, cls = '') {
  const p = ex.frames[ex.thumb ?? ex.frames.length - 1];
  const props = typeof ex.props === 'function' ? ex.props(p) : ex.props;
  return `<svg class="fig ${cls}" viewBox="0 10 200 150" aria-hidden="true">${renderPose(p, props, ex.hl)}</svg>`;
}

// Animate a figure inside an <svg> element. Returns a stop function.
export function animate(svg, ex) {
  let raf = 0;
  let last = 0;
  const start = performance.now();
  const period = ex.period || 3000;
  const draw = (now) => {
    raf = requestAnimationFrame(draw);
    if (now - last < 33) return;
    last = now;
    svg.innerHTML = svgFor(ex, ((now - start) % period) / period);
  };
  raf = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(raf);
}
