// Program engine: phases, weekly schedule, session templates and the
// generator that turns a template into an exact 15:00 timeline.
import { EX, LADDERS } from './exercises.js';

export const SESSION_SEC = 15 * 60;

export const PHASES = {
  1: { name: 'Foundation', goal: 'Win back full straightening, wake up the quads and glutes, build a base of strength and stamina.',
    depth: 'Quarter-depth bends only (about 30–45°).' },
  2: { name: 'Build', goal: 'Progressive strength with more load, single-leg work and harder bike intervals.',
    depth: 'Bend up to about 60°, stop short of any pinch.' },
  3: { name: 'Strengthen & Stabilize', goal: 'Heavier and deeper, slow step-downs, tougher balance and longer intervals.',
    depth: 'Bend up to 90° (thighs toward parallel) if pain-free.' },
  4: { name: 'Resilience', goal: 'Controlled sideways and low-impact hopping work, power, and conditioning.',
    depth: 'Full comfortable range.' },
};

// Criteria to move from phase N to N+1. Evaluated against the latest check-in and recent logs.
export const CRITERIA = {
  1: { days: 14, pain: 3, sts: 12, balR: 20, ext: 95, flex: 75 },
  2: { days: 21, pain: 2, sts: 15, balR: 30, ext: 98, flex: 85 },
  3: { days: 28, pain: 1.5, sts: 18, balR: 45, ext: 100, flex: 90, stepdown: true, lateral: 7 },
};

// Weekly plan. Index 0 = Monday.
export const WEEK = [
  { am: 'strengthA', pm: 'bikeEndurance' },
  { am: 'upperCore', pm: 'mobilityRehab' },
  { am: 'strengthB', pm: 'bikeIntervals' },
  { am: 'balanceControl', pm: 'bikeEndurance' },
  { am: 'metabolic', pm: 'mobilityRehab' },
  { am: 'strengthA', pm: 'bikeIntervals' },
  { am: 'recovery', pm: 'mobilityRehab' },
];

export const TEMPLATES = {
  strengthA: { title: 'Strength A', focus: 'Squat · push · hinge · pull · knee' },
  strengthB: { title: 'Strength B', focus: 'Single-leg · pull · glutes · push · core' },
  upperCore: { title: 'Upper Body & Core', focus: 'Push · pull · arms · core, knee rest day' },
  balanceControl: { title: 'Knee Control', focus: 'Balance · hamstrings · hips · quads' },
  metabolic: { title: 'Full-Body Circuit', focus: 'Cardio bursts + strength, short rests' },
  recovery: { title: 'Recovery', focus: 'Easy spin · foam roller · range of motion' },
  bikeEndurance: { title: 'Bike + Knee Rehab', focus: 'Steady ride, then rehab on the mat' },
  bikeIntervals: { title: 'Bike Intervals + Core', focus: 'Hard/easy intervals, then core' },
  mobilityRehab: { title: 'Mobility & Rehab', focus: 'Roll · range of motion · activation · balance' },
};

// Ordered from easiest to hardest so later phases naturally pick harder variants.
const POOLS = {
  squat: ['mini_squat', 'sit_stand', 'goblet_box', 'thruster'],
  single: ['sit_stand', 'split_squat', 'step_up', 'sl_box_squat', 'reverse_lunge', 'step_down', 'lateral_lunge'],
  hinge: ['bridge', 'good_morning', 'rdl', 'sl_rdl'],
  glute: ['bridge', 'clamshell', 'side_abd', 'sl_bridge', 'bridge_march', 'band_walk'],
  hipab: ['clamshell', 'side_abd', 'band_walk'],
  quad: ['quad_set', 'slr', 'tke', 'wall_sit', 'seated_ext'],
  ham: ['ham_curl', 'sl_bridge', 'rdl'],
  push: ['incline_pushup', 'floor_press', 'ohp', 'pushup'],
  pull: ['band_row', 'row', 'pullover', 'band_pull', 'bent_row'],
  arms: ['curl', 'lateral_raise', 'triceps', 'band_pull', 'curl_press'],
  core: ['dead_bug', 'toe_taps', 'plank', 'reverse_crunch', 'side_plank', 'suitcase_march', 'hollow'],
  balance: ['tandem', 'sl_balance', 'balance_reach', 'sl_rdl'],
  calf: ['calf_raise', 'sl_calf_raise'],
  cardio: ['fast_march', 'shadow_box', 'step_jack', 'shuffle', 'pogo'],
  rom: ['heel_slide', 'seated_flexion', 'heel_prop'],
};

// ---- date helpers ----
export const iso = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
export const dow = (s) => (parseISO(s).getDay() + 6) % 7; // Monday = 0

export function weekInfo(state, date) {
  const days = Math.max(0, daysBetween(state.startDate, date));
  const week = Math.floor(days / 7);
  const block = week % 4; // 0,1,2 build, 3 = lighter week
  return { week, block, deload: block === 3 };
}

// ---- selection ----
function usable(id, phase, easy) {
  const e = EX[id];
  if (!e) return false;
  // Easy-knee days choose as if one phase lower and skip anything with real knee load.
  const p = easy ? Math.max(1, phase - 1) : phase;
  if (easy && e.knee >= 2) return false;
  return e.ph[0] <= p && p <= e.ph[1];
}

function pick(pool, phase, easy, seed, used) {
  let ids = POOLS[pool].filter((id) => usable(id, phase, easy) && !used.has(id));
  if (!ids.length) ids = POOLS[pool].filter((id) => EX[id].ph[0] <= phase && !used.has(id) && (!easy || EX[id].knee < 2));
  if (!ids.length) ids = ['march'];
  // Prefer the harder half of the pool in later phases.
  const lean = ids.length > 2 && phase >= 3 ? ids.slice(Math.floor(ids.length / 3)) : ids;
  const id = lean[Math.abs(seed) % lean.length];
  used.add(id);
  return id;
}

// ---- timeline building ----
const round5 = (n) => Math.max(15, Math.round(n / 5) * 5);

function phaseTiming(phase, block) {
  const base = { 1: [35, 20], 2: [40, 20], 3: [40, 15], 4: [45, 15] }[phase];
  const workAdj = [0, 5, 5, -5][block];
  const restAdj = [0, 0, -5, 10][block];
  return { work: base[0] + workAdj, rest: Math.max(10, base[1] + restAdj) };
}

class Builder {
  constructor() { this.segs = []; }
  work(id, dur, opts = {}) {
    const e = EX[id];
    if (e.each && !opts.noSides) {
      const side = round5(dur);
      this.segs.push({ type: 'work', ex: id, dur: side, side: 'R', ...opts });
      this.segs.push({ type: 'switch', ex: id, dur: 5, side: 'L' });
      this.segs.push({ type: 'work', ex: id, dur: side, side: 'L', ...opts });
    } else {
      this.segs.push({ type: 'work', ex: id, dur, ...opts });
    }
    return this;
  }
  rest(dur, label) { this.segs.push({ type: 'rest', dur, label }); return this; }
  ready(dur = 10) { this.segs.unshift({ type: 'ready', dur }); return this; }
  len() { return this.segs.reduce((a, s) => a + s.dur, 0); }
}

// Run a circuit of exercise ids for as many rounds as fit in `budget` seconds.
function circuit(b, ids, budget, { work, rest, maxRounds = 4, eachFactor = 0.75 }) {
  const side = round5(work * eachFactor);
  const itemLen = (id) => (EX[id].each ? side * 2 + 5 : work);
  // Fill rounds item by item; a final partial round is fine.
  const items = [];
  let used = 0;
  outer: for (let r = 0; r < maxRounds; r++) {
    for (const id of ids) {
      const need = itemLen(id) + (items.length ? rest : 0);
      if (used + need > budget) break outer;
      items.push({ id, r });
      used += need;
    }
  }
  if (!items.length) items.push({ id: ids[0], r: 0 });
  const rounds = items[items.length - 1].r + 1;
  // spread spare time into rests (max +10s each); the remainder goes to the cool-down
  const nRests = items.length - 1;
  const add = nRests ? Math.min(10, Math.floor(Math.max(0, budget - used) / nRests)) : 0;
  items.forEach((it, k) => {
    if (k > 0) b.rest(rest + add, it.r !== items[k - 1].r ? `Round ${it.r + 1} of ${rounds}` : null);
    b.work(it.id, EX[it.id].each ? side : work, { round: it.r + 1, rounds });
  });
  return rounds;
}

function fitToTotal(b, coolIds) {
  b.rest(10);
  coolIds.forEach((id, i) => {
    b.work(id, 30, { cool: true });
    if (i < coolIds.length - 1) b.rest(5);
  });
  // Flexible units (cool-down and items marked flex) absorb the difference to exactly 15:00,
  // in 5-second steps; both sides of a one-side-at-a-time move change together.
  const units = [];
  b.segs.forEach((s, i) => {
    if (s.type !== 'work' || !(s.flex || s.cool)) return;
    if (s.side === 'L' && units.length && units[units.length - 1][0].ex === s.ex) units[units.length - 1].push(s);
    else units.push([s]);
  });
  let diff = SESSION_SEC - b.len();
  let guard = 0;
  for (let i = 0; units.length && Math.abs(diff) >= 10 && guard < 5000; i++, guard++) {
    const u = units[i % units.length];
    const step = 5 * u.length;
    if (diff > 0 && diff >= step) { u.forEach((s) => (s.dur += 5)); diff -= step; }
    else if (diff < 0 && u[0].dur > 20) { u.forEach((s) => (s.dur -= 5)); diff += step; }
    else if (units.every((x) => (diff > 0 ? diff < 5 * x.length : x[0].dur <= 20))) break;
  }
  // put the last few seconds into the longest rest
  const rests = b.segs.filter((s) => s.type === 'rest').sort((a, c) => c.dur - a.dur);
  if (rests.length) rests[0].dur = Math.max(5, rests[0].dur + diff);
}

function seq(b, list, gap = 10, flex = false) {
  list.forEach(([id, dur, opts], i) => {
    b.work(id, dur, flex ? { flex: true, ...opts } : opts);
    if (i < list.length - 1) b.rest(gap);
  });
}

function bikeIntervals(phase, block, easy) {
  // [hardSec, easySec, reps, hardId]
  let plan = { 1: [30, 60, 5, 'bike_hard'], 2: [30, 30, 6, 'bike_hard'], 3: [40, 20, 6, 'bike_hard'], 4: [20, 40, 7, 'bike_sprint'] }[phase];
  plan = [...plan];
  if (block === 1) plan[2] += 1;
  if (block === 2) { plan[0] += 10; }
  if (block === 3) plan[2] = Math.max(3, plan[2] - 2);
  if (easy) plan = [30, 60, 4, 'bike_steady'];
  return plan;
}

export function buildSession(state, date, slot, opts = {}) {
  const phase = state.phase;
  const { week, block, deload } = weekInfo(state, date);
  const easy = !!opts.easy;
  const day = dow(date);
  const tplKey = opts.template || WEEK[day][slot];
  const salt = Object.keys(TEMPLATES).indexOf(tplKey) * 3 + (day === 5 ? 1 : 0); // Saturday's Strength A differs from Monday's
  const rot = Math.floor(week / 2) + salt;
  const used = new Set();
  const P = (pool, salt = 0) => pick(pool, phase, easy, rot + salt, used);
  const timing = phaseTiming(phase, block);
  if (easy) timing.rest += 5;
  const b = new Builder();
  b.ready(10);
  let cool = [];

  switch (tplKey) {
    case 'strengthA': {
      seq(b, [['march', 45], ['hinge_warm', 40], ['arm_circles', 30]]);
      b.rest(10, 'Circuit');
      const ids = [P('squat'), P('push'), P('hinge', 1), P('pull'), P('quad', 1)];
      circuit(b, ids, 900 - 10 - b.len() - 100, { ...timing, maxRounds: deload ? 2 : 3 });
      cool = ['hipflex_stretch', 'chest_opener'];
      break;
    }
    case 'strengthB': {
      seq(b, [['march', 40], ['standing_catcow', 40], ['trunk_rotation', 30]]);
      b.rest(10, 'Circuit');
      const ids = [phase === 1 ? P('squat', 1) : P('single'), P('pull', 1), P('glute', 2), P('push', 2), P('core')];
      circuit(b, ids, 900 - 10 - b.len() - 100, { ...timing, maxRounds: deload ? 2 : 3 });
      cool = ['calf_stretch'];
      break;
    }
    case 'upperCore': {
      seq(b, [['arm_circles', 40], ['trunk_rotation', 30], ['march', 40]]);
      b.rest(10, 'Circuit');
      used.add('band_pull');
      const ids = [P('push', 3), P('pull', 2), P('arms'), P('core', 1), 'tke', P('arms', 1)];
      circuit(b, ids, 900 - 10 - b.len() - 70, { ...timing, maxRounds: deload ? 2 : 3 });
      cool = ['chest_opener'];
      break;
    }
    case 'balanceControl': {
      seq(b, [['bike_easy', 150]]);
      b.rest(15, 'Off the bike');
      const ids = [P('balance'), 'ham_curl', P('hipab', 1), P('quad', 2), P('calf'), P('core', 2)];
      circuit(b, ids, 900 - 10 - b.len() - 70, { ...timing, maxRounds: 2 });
      cool = ['seated_flexion'];
      break;
    }
    case 'metabolic': {
      seq(b, [['march', 40], ['arm_circles', 30], ['hinge_warm', 30]]);
      b.rest(10, 'Circuit');
      const c1 = P('cardio'); const c2 = P('cardio', 1);
      const ids = [c1, P('squat', 2), P('push', 1), c2, P('hinge', 2), P('core', 3)];
      const t = { work: timing.work - 5, rest: Math.max(10, timing.rest - 5) };
      circuit(b, ids, 900 - 10 - b.len() - 70, { ...t, maxRounds: deload ? 2 : 3 });
      cool = ['hipflex_stretch'];
      break;
    }
    case 'recovery': {
      seq(b, [['bike_easy', 300]]);
      b.rest(15, 'To the mat');
      seq(b, [['roll_quads', 60], ['roll_hams', 60], ['roll_calves', 50], ['roll_tspine', 60], ['heel_slide', 40]], 10, true);
      cool = ['ham_stretch', 'breathing'];
      break;
    }
    case 'bikeEndurance': {
      const blocks = deload ? [['bike_easy', 120], ['bike_steady', 300], ['bike_recover', 60]]
        : [['bike_easy', 120], ['bike_steady', 150], ['bike_steady', 60, { label: 'Higher cadence', voice: 'Same effort, spin faster for one minute.' }],
          ['bike_steady', 150], ['bike_steady', 60, { label: 'Add resistance', voice: 'Add a little resistance, same cadence.' }], ['bike_recover', 60]];
      blocks.forEach(([id, d, o]) => b.work(id, d, o || {}));
      b.rest(15, 'To the mat');
      const rehab = phase <= 1 ? ['heel_prop', 'slr', 'clamshell'] : [P('quad', 3), P('glute', 3), P('balance', 3)];
      seq(b, rehab.map((id) => [id, 30]), 10, true);
      cool = ['breathing'];
      break;
    }
    case 'bikeIntervals': {
      b.work('bike_easy', 120);
      const [h, e, reps, hardId] = bikeIntervals(phase, block, easy);
      for (let i = 0; i < reps; i++) {
        b.work(hardId, h, { label: `Interval ${i + 1} of ${reps}` });
        b.work('bike_recover', e, { label: i === reps - 1 ? 'Cool down' : 'Recover' });
      }
      b.work('bike_recover', 60, { label: 'Cool down' });
      b.rest(15, 'To the mat');
      const ids = [P('core', 4), P('core', 5)];
      seq(b, ids.map((id) => [id, 40]), 10, true);
      cool = ['ham_stretch'];
      break;
    }
    case 'mobilityRehab':
    default: {
      const list = [['roll_quads', 50], ['roll_hams', 50], ['heel_slide', 35], ['seated_flexion', 35]];
      if (phase <= 2) list.push(['heel_prop', 35], ['slr', 30], [P('hipab', 4), 30]);
      else list.push(['tke', 30], [P('glute', 4), 30], [P('hipab', 4), 30]);
      list.push([phase <= 1 ? 'sl_balance' : P('balance', 4), 30]);
      seq(b, list, 10, true);
      cool = ['ham_stretch', 'breathing'];
      break;
    }
  }

  fitToTotal(b, cool);
  const segs = b.segs;
  let t = 0;
  for (const s of segs) { s.start = t; t += s.dur; }
  // annotate each rest/ready/switch with what comes next
  for (let i = 0; i < segs.length; i++) {
    if (segs[i].type !== 'work') {
      const nx = segs.slice(i + 1).find((s) => s.type === 'work');
      if (nx) { segs[i].next = nx.ex; segs[i].nextSide = nx.side; segs[i].nextLabel = nx.label; }
    }
  }
  const exIds = [...new Set(segs.filter((s) => s.type === 'work').map((s) => s.ex))];
  return {
    key: `${date}-${slot}`, date, slot, template: tplKey, ...TEMPLATES[tplKey],
    phase, week: week + 1, block, deload, easy, segments: segs, exercises: exIds, total: t,
  };
}

// ---- load guidance ----
export function loadFor(state, id) {
  const e = EX[id];
  if (!e || !e.load) return null;
  const ladder = LADDERS[e.load];
  const idx = Math.max(0, Math.min(ladder.length - 1, state.loads?.[id] ?? e.start ?? 0));
  return { label: ladder[idx], idx, max: ladder.length - 1 };
}

export function depthNote(phase, id) {
  const e = EX[id];
  if (!e) return null;
  if (e.tags.includes('squat') || e.tags.includes('single')) return PHASES[phase].depth;
  return null;
}

// ---- progression ----
export function recentPain(state, days = 7, today = iso(new Date())) {
  const xs = state.sessions.filter((s) => s.painDuring != null && daysBetween(s.date, today) < days).map((s) => s.painDuring);
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function evaluatePhase(state, today = iso(new Date())) {
  const phase = state.phase;
  if (phase >= 4) return { maxed: true, checks: [] };
  const c = CRITERIA[phase];
  const ci = state.checkins[state.checkins.length - 1] || {};
  const days = daysBetween(state.phaseStart, today);
  const pain = recentPain(state, 7, today);
  const worseMornings = Object.entries(state.mornings || {}).filter(([d, v]) => v === 'worse' && daysBetween(d, today) < 5).length;
  const checks = [
    { label: `${c.days}+ days in this phase`, ok: days >= c.days, val: `${days} days` },
    { label: `Knee pain during sessions ≤ ${c.pain}/10 (7-day avg)`, ok: pain != null && pain <= c.pain, val: pain == null ? 'no logs yet' : pain.toFixed(1) },
    { label: 'No "worse than usual" mornings in the last 5 days', ok: worseMornings === 0, val: worseMornings ? `${worseMornings}` : 'none' },
    { label: `30-second sit-to-stand ≥ ${c.sts}`, ok: (ci.sts ?? 0) >= c.sts, val: ci.sts ?? '—' },
    { label: `Right-leg balance ≥ ${c.balR} s`, ok: (ci.balR ?? 0) >= c.balR, val: ci.balR != null ? `${ci.balR} s` : '—' },
    { label: `Straightening ≥ ${c.ext}%`, ok: (ci.ext ?? 0) >= c.ext, val: ci.ext != null ? `${ci.ext}%` : '—' },
    { label: `Bending ≥ ${c.flex}%`, ok: (ci.flex ?? 0) >= c.flex, val: ci.flex != null ? `${ci.flex}%` : '—' },
    { label: 'No giving-way episodes since last check-in', ok: ci.givingWay === false, val: ci.givingWay == null ? '—' : ci.givingWay ? 'yes' : 'none' },
  ];
  if (c.stepdown) checks.push({ label: '10 slow step-downs on the right with the knee tracking straight', ok: ci.stepdown === true, val: ci.stepdown == null ? '—' : ci.stepdown ? 'yes' : 'not yet' });
  if (c.lateral) checks.push({ label: `Side-to-side moves comfort ≥ ${c.lateral}/10`, ok: (ci.lateral ?? 0) >= c.lateral, val: ci.lateral ?? '—' });
  return { ready: checks.every((x) => x.ok), checks, next: phase + 1 };
}

export function isEasyDay(state, date) {
  if (state.manualEasy) return true;
  if (state.easyUntil && daysBetween(date, state.easyUntil) >= 0) return true;
  return state.mornings?.[date] === 'worse';
}
