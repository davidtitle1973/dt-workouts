import * as store from './store.js';
import { EX, ALL, LADDERS } from './exercises.js';
import { buildSession, PHASES, CRITERIA, WEEK, TEMPLATES, slotsFor, SLOT_LABEL, SESSIONS_PER_WEEK, iso, parseISO, daysBetween, dow, weekInfo, evaluatePhase, isEasyDay, loadFor } from './program.js';
import { staticSvg, animate } from './figure.js';
import { openPlayer, fmt } from './player.js';
import * as audio from './audio.js';
import { lineChart } from './chart.js';

const $ = (s, r = document) => r.querySelector(s);
const main = $('#main');
const overlay = $('#overlay');
let state = store.load();
let view = 'today';
let libFilter = 'all';
let stopSheetAnim = () => {};
audio.configure(state.settings);

const today = () => iso(new Date());
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const addDays = (d, n) => { const x = parseISO(d); x.setDate(x.getDate() + n); return iso(x); };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function sessionLog(key) { return state.sessions.filter((s) => s.key === key).sort((a, b) => b.completedPct - a.completedPct)[0]; }
const isDone = (key) => (sessionLog(key)?.completedPct ?? 0) >= 80;

function checkinDue() {
  const last = state.checkins[state.checkins.length - 1];
  return !last || daysBetween(last.date, today()) >= 7;
}

// ---------------------------------------------------------------- navigation
document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; render(); window.scrollTo(0, 0); }));

function render() {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  if (!state.onboarded) return showOnboarding();
  ({ today: renderToday, progress: renderProgress, library: renderLibrary, settings: renderSettings })[view]();
}

function openOverlay(html, cls = '') {
  overlay.innerHTML = `<div class="sheet ${cls}">${html}</div>`;
  overlay.hidden = false;
  document.body.classList.add('locked');
  return overlay.firstElementChild;
}
function closeOverlay() {
  stopSheetAnim(); stopSheetAnim = () => {};
  overlay.hidden = true; overlay.innerHTML = '';
  document.body.classList.remove('locked');
  render();
}

// ---------------------------------------------------------------- today
function renderToday() {
  const d = today();
  const { week, deload } = weekInfo(state, d);
  const easy = isEasyDay(state, d);
  const ph = PHASES[state.phase];
  const evalr = evaluatePhase(state);
  const dateLabel = parseISO(d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const morning = state.mornings[d];

  let html = `<header class="hero">
    <div class="eyebrow">${esc(dateLabel)}</div>
    <h1>Today</h1>
    <div class="phase-line"><span class="pill accent">Phase ${state.phase} · ${ph.name}</span><span class="pill">Week ${week + 1}</span>${deload ? '<span class="pill soft">Lighter week</span>' : ''}</div>
  </header>`;

  if (evalr.ready) html += banner('up', `You've met the criteria for <b>Phase ${evalr.next}: ${PHASES[evalr.next].name}</b>.`, 'Review', 'phase');
  if (checkinDue()) html += banner('check', 'Weekly check-in is due: 3 quick tests, about 3 minutes.', 'Start', 'checkin');

  if (!morning) {
    html += `<section class="card morning">
      <div class="card-title">How's the knee this morning, compared with usual?</div>
      <div class="seg3">
        <button data-morning="better">Better</button><button data-morning="same">Same</button><button data-morning="worse">Worse</button>
      </div>
      <p class="fine">"Worse" switches today to easy-knee versions. This is how the app checks that yesterday's load was OK.</p>
    </section>`;
  }
  if (easy) {
    html += banner('easy', `<b>Easy-knee day.</b> Knee-heavy moves are swapped for gentler ones and intervals are toned down.`, state.manualEasy ? 'Turn off' : null, 'easyoff');
  }

  for (const slot of slotsFor(d)) {
    const s = buildSession(state, d, slot, { easy });
    const done = isDone(s.key);
    const thumbs = s.exercises.filter((id) => !EX[id].tags.includes('bike') || id === 'bike_easy').slice(0, 7);
    html += `<section class="card session ${done ? 'done' : ''}">
      <div class="session-head">
        <div><div class="eyebrow">${SLOT_LABEL[slot]} · ${Math.round(s.total / 60)} min</div><h2>${esc(s.title)}</h2><div class="muted">${esc(s.focus)}</div></div>
        ${done ? '<div class="done-badge" aria-label="Done">✓</div>' : ''}
      </div>
      <div class="thumbs">${thumbs.map((id) => `<button class="thumb" data-ex="${id}" aria-label="${esc(EX[id].name)}">${staticSvg(EX[id])}</button>`).join('')}</div>
      <details><summary>See the plan</summary>${planList(s)}</details>
      <button class="btn primary block" data-start="${slot}">${done ? 'Do it again' : 'Start workout'}</button>
    </section>`;
  }

  // week strip
  const monday = addDays(d, -dow(d));
  html += `<section class="card"><div class="card-title">This week</div><div class="weekstrip">`;
  for (let i = 0; i < 7; i++) {
    const dd = addDays(monday, i);
    const dots = slotsFor(dd).map((sl) => `<i class="${isDone(`${dd}-${sl}`) ? 'on' : ''} ${sl === 'day' ? 'long' : ''}" title="${SLOT_LABEL[sl]}"></i>`).join('');
    html += `<div class="wday ${dd === d ? 'today' : ''}"><span>${DAYS[i]}</span>${dots}</div>`;
  }
  html += `</div></section>`;
  html += `<label class="card toggle-row"><span><b>Easy-knee mode</b><br><span class="muted">Turn on for a flare-up. Stays on until you turn it off.</span></span><input type="checkbox" id="manualEasy" ${state.manualEasy ? 'checked' : ''}></label>`;

  main.innerHTML = html;
  main.querySelectorAll('[data-morning]').forEach((b) => b.addEventListener('click', () => {
    store.update((s) => { s.mornings[d] = b.dataset.morning; });
    render();
  }));
  main.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => startWorkout(b.dataset.start)));
  main.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => showExercise(b.dataset.ex)));
  main.querySelectorAll('[data-banner]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.banner;
    if (k === 'checkin') showCheckin();
    if (k === 'phase') showPhaseReview();
    if (k === 'easyoff') { store.update((s) => { s.manualEasy = false; }); render(); }
  }));
  $('#manualEasy').addEventListener('change', (e) => { store.update((s) => { s.manualEasy = e.target.checked; }); render(); });
}

function banner(kind, text, btn, key) {
  return `<div class="banner ${kind}"><div>${text}</div>${btn ? `<button class="btn small" data-banner="${key}">${btn}</button>` : ''}</div>`;
}

function planList(s) {
  const rows = [];
  for (const seg of s.segments) {
    if (seg.type !== 'work') continue;
    const prev = rows[rows.length - 1];
    if (seg.side === 'L' && prev && prev.ex === seg.ex) { prev.each = true; continue; }
    rows.push({ ex: seg.ex, dur: seg.dur, label: seg.label, round: seg.round, cool: seg.cool });
  }
  // collapse repeated circuit rounds
  const out = [];
  const seen = new Map();
  for (const r of rows) {
    const k = r.round ? `c-${r.ex}` : `${out.length}`;
    if (r.round && seen.has(k)) { seen.get(k).times++; continue; }
    const item = { ...r, times: 1 };
    seen.set(k, item); out.push(item);
  }
  return `<ol class="plan">${out.map((r) => {
    const e = EX[r.ex];
    const ld = loadFor(state, r.ex);
    const dur = `${r.dur}s${r.each ? ' each side' : ''}${r.times > 1 ? ` × ${r.times}` : ''}`;
    return `<li><button class="linkish" data-ex="${r.ex}">${esc(r.label && e.tags.includes('bike') ? `${e.name} · ${r.label}` : e.name)}</button><span class="muted">${dur}${ld ? ` · ${ld.label}` : ''}</span></li>`;
  }).join('')}</ol>`;
}

function startWorkout(slot) {
  const d = today();
  const s = buildSession(state, d, slot, { easy: isEasyDay(state, d) });
  audio.configure(state.settings);
  audio.unlock();
  overlay.hidden = false;
  document.body.classList.add('locked');
  overlay.innerHTML = '';
  const startedAt = new Date().toISOString();
  const p = openPlayer(overlay, s, state, {
    onDone: (res) => showLog(s, { ...res, startedAt }),
  });
  p.play();
}

// ---------------------------------------------------------------- post-session log
function showLog(s, res) {
  const loaded = s.exercises.filter((id) => EX[id].load);
  const scale = (name, n0, n1, hint) => `<div class="scale" data-name="${name}">${Array.from({ length: n1 - n0 + 1 }, (_, i) => `<button type="button" data-v="${n0 + i}">${n0 + i}</button>`).join('')}</div><div class="scale-hint">${hint}</div>`;
  const sheet = openOverlay(`
    <h2>${res.completedPct >= 100 ? 'Workout complete 🎉' : `Logged ${res.completedPct}%`}</h2>
    <p class="muted">${esc(s.title)} · ${fmt(res.seconds)}</p>
    <div class="field"><label>How hard was it overall?</label>${scale('rpe', 1, 10, '<span>1 very easy</span><span>10 max effort</span>')}</div>
    <div class="field"><label>Right knee pain <b>during</b> the workout</label>${scale('pain', 0, 10, '<span>0 none</span><span>3 OK</span><span>5+ too much</span>')}</div>
    ${loaded.length ? `<div class="field"><label>How did the weights / bands feel?</label>${loaded.map((id) => {
      const ld = loadFor(state, id);
      return `<div class="loadrow" data-id="${id}"><span>${esc(EX[id].name)} <span class="muted">${ld.label}</span></span><span class="seg3 small"><button type="button" data-v="easy">Easy</button><button type="button" data-v="ok" class="on">Right</button><button type="button" data-v="hard">Too hard</button></span></div>`;
    }).join('')}<p class="fine">"Easy" moves you up a step next time; "Too hard" moves you down.</p></div>` : ''}
    <div class="field"><label for="notes">Notes</label><textarea id="notes" rows="2" placeholder="Anything worth remembering"></textarea></div>
    <button class="btn primary block" id="saveLog">Save</button>
  `, 'log');
  const vals = { rpe: null, pain: null };
  sheet.querySelectorAll('.scale').forEach((sc) => sc.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    sc.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    vals[sc.dataset.name] = Number(b.dataset.v);
  }));
  const ratings = {};
  sheet.querySelectorAll('.loadrow').forEach((row) => row.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    row.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    ratings[row.dataset.id] = b.dataset.v;
  }));
  $('#saveLog').addEventListener('click', () => {
    const msgs = [];
    store.update((st) => {
      st.sessions.push({ key: s.key, date: s.date, slot: s.slot, template: s.template, phase: s.phase, easy: s.easy,
        startedAt: res.startedAt, completedPct: res.completedPct, seconds: res.seconds, rpe: vals.rpe, painDuring: vals.pain,
        notes: $('#notes').value.trim(), ratings });
      for (const [id, r] of Object.entries(ratings)) {
        const cur = loadFor(st, id); if (!cur) continue;
        // Weights jump a lot (5 → 10 → 20 lb), so move up only after two "easy" ratings in a row.
        st.easyStreak = st.easyStreak || {};
        if (r === 'easy') {
          st.easyStreak[id] = (st.easyStreak[id] || 0) + 1;
          if (st.easyStreak[id] >= 2 && cur.idx < cur.max) { st.loads[id] = cur.idx + 1; st.easyStreak[id] = 0; msgs.push(`${EX[id].name}: up to ${LADDERS[EX[id].load][cur.idx + 1]}`); }
          else if (cur.idx < cur.max) msgs.push(`${EX[id].name}: one more "easy" and it moves up to ${LADDERS[EX[id].load][cur.idx + 1]}. Meanwhile slow the lowering to 3–4 seconds.`);
        } else st.easyStreak[id] = 0;
        if (r === 'hard' && cur.idx > 0) { st.loads[id] = cur.idx - 1; msgs.push(`${EX[id].name}: down to ${LADDERS[EX[id].load][cur.idx - 1]}`); }
      }
      if ((vals.pain ?? 0) >= 5) { st.easyUntil = addDays(s.date, 1); msgs.push('Knee pain was 5+, so today and tomorrow are easy-knee days. If pain is still up in 2 days, or the knee swells, locks or gives way, get it checked.'); }
    });
    closeOverlay();
    if (msgs.length) toast(msgs.join('<br>'));
  });
}

function toast(html) {
  const t = document.createElement('div');
  t.className = 'toast'; t.innerHTML = html;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 5200);
  setTimeout(() => t.remove(), 5800);
  t.addEventListener('click', () => t.remove());
}

// ---------------------------------------------------------------- exercise sheet
function showExercise(id) {
  const e = EX[id];
  const ld = loadFor(state, id);
  const phases = e.ph[0] === e.ph[1] ? `Phase ${e.ph[0]}` : `Phases ${e.ph[0]}–${e.ph[1]}`;
  const kneeTxt = ['No knee load', 'Light knee load', 'Moderate knee load', 'High knee load'][e.knee];
  const sheet = openOverlay(`
    <button class="icon-btn close" data-close aria-label="Close">✕</button>
    <svg class="fig big" viewBox="0 10 200 150" id="exFig"></svg>
    <h2>${esc(e.name)}</h2>
    <div class="p-chips"><span class="chip">${phases}</span><span class="chip">${kneeTxt}</span>${e.each ? '<span class="chip">Each side</span>' : ''}</div>
    <p>${esc(e.cue)}</p>
    <p class="tip">${esc(e.tips)}</p>
    ${ld ? `<div class="field"><label>Your current level</label><div class="stepper"><button data-load="-1" aria-label="Lighter">−</button><b id="ldLabel">${ld.label}</b><button data-load="1" aria-label="Heavier">+</button></div></div>` : ''}
  `, 'ex');
  stopSheetAnim = animate($('#exFig', sheet), e);
  sheet.querySelector('[data-close]').addEventListener('click', closeOverlay);
  sheet.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
    const cur = loadFor(state, id);
    const n = Math.max(0, Math.min(cur.max, cur.idx + Number(b.dataset.load)));
    store.update((s) => { s.loads[id] = n; });
    $('#ldLabel', sheet).textContent = loadFor(state, id).label;
  }));
}
overlay.addEventListener('click', (e) => { if (e.target === overlay && !overlay.querySelector('.player')) closeOverlay(); });

// ---------------------------------------------------------------- check-in
function showCheckin(onSaved) {
  const last = state.checkins[state.checkins.length - 1] || {};
  const ph = state.phase;
  const sheet = openOverlay(`
    <button class="icon-btn close" data-close aria-label="Close">✕</button>
    <h2>Weekly check-in</h2>
    <p class="muted">These numbers decide when you're ready to progress. Be honest. Go only as far as is comfortable.</p>

    <div class="field">
      <label>1 · 30-second sit-to-stand</label>
      <p class="fine">Arms crossed, sit on a standard chair. Count full stands in 30 seconds. Stop early if the knee hurts.</p>
      <button class="btn small" id="stsTimer">Start 30-second timer</button> <span id="stsClock" class="clock"></span>
      <div class="numrow"><input type="number" inputmode="numeric" id="sts" min="0" max="40" placeholder="Stands" value="${last.sts ?? ''}"> <span class="muted">stands</span></div>
    </div>

    <div class="field">
      <label>2 · Single-leg balance (up to 60 s)</label>
      <p class="fine">Near a counter. Soft knee, hands on hips. Tap Start, then tap again when the other foot touches down.</p>
      <div class="balrow"><span>Right</span><button class="btn small" data-sw="balR">Start</button><input type="number" inputmode="numeric" id="balR" min="0" max="60" value="${last.balR ?? ''}"><span class="muted">s</span></div>
      <div class="balrow"><span>Left</span><button class="btn small" data-sw="balL">Start</button><input type="number" inputmode="numeric" id="balL" min="0" max="60" value="${last.balL ?? ''}"><span class="muted">s</span></div>
    </div>

    <div class="field">
      <label>3 · How far does the right knee <b>straighten</b> compared with the left? <output id="extOut">${last.ext ?? 95}%</output></label>
      <input type="range" id="ext" min="80" max="100" step="1" value="${last.ext ?? 95}">
      <p class="fine">Sit with both legs out. 100% = the back of the knee rests flat like the left one.</p>
    </div>
    <div class="field">
      <label>4 · How far does it <b>bend</b> comfortably compared with the left? <output id="flexOut">${last.flex ?? 75}%</output></label>
      <input type="range" id="flex" min="40" max="100" step="1" value="${last.flex ?? 75}">
      <p class="fine">Lying down, slide each heel toward you. Compare where each heel stops before resistance or pain.</p>
    </div>

    <div class="field"><label>5 · Push-ups in a row (optional)</label><input type="number" inputmode="numeric" id="pushups" min="0" max="100" value="${last.pushups ?? ''}"></div>

    <div class="field"><label>6 · Any time the knee <b>gave way</b>, buckled or locked since the last check-in?</label>
      <div class="seg3" data-yn="givingWay"><button type="button" data-v="false">No</button><button type="button" data-v="true">Yes</button></div></div>

    ${ph >= 3 ? `<div class="field"><label>7 · 10 slow step-downs on the right with the knee staying over the 2nd toe, pain-free?</label>
      <div class="seg3" data-yn="stepdown"><button type="button" data-v="true">Yes</button><button type="button" data-v="false">Not yet</button></div></div>
      <div class="field"><label>8 · Comfort with side-to-side moves in daily life (0–10) <output id="latOut">${last.lateral ?? 5}</output></label><input type="range" id="lateral" min="0" max="10" value="${last.lateral ?? 5}"></div>` : ''}

    <div class="field"><label>How does the knee feel overall? (0 = awful, 10 = normal) <output id="ovOut">${last.overall ?? 6}</output></label><input type="range" id="overall" min="0" max="10" value="${last.overall ?? 6}"></div>

    <button class="btn primary block" id="saveCheck">Save check-in</button>
  `, 'checkin');
  sheet.querySelector('[data-close]').addEventListener('click', closeOverlay);
  const yn = {};
  sheet.querySelectorAll('[data-yn]').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    yn[g.dataset.yn] = b.dataset.v === 'true';
  }));
  [['ext', 'extOut', '%'], ['flex', 'flexOut', '%'], ['lateral', 'latOut', ''], ['overall', 'ovOut', '']].forEach(([i, o, u]) => {
    const inp = $('#' + i, sheet); if (inp) inp.addEventListener('input', () => { $('#' + o, sheet).textContent = inp.value + u; });
  });
  // sit-to-stand timer
  $('#stsTimer', sheet).addEventListener('click', () => {
    audio.configure(state.settings); audio.unlock();
    let n = 33;
    const clock = $('#stsClock', sheet);
    audio.say('Get ready. Three, two, one.');
    const iv = setInterval(() => {
      n--;
      if (!sheet.isConnected) return clearInterval(iv);
      if (n > 30) { clock.textContent = `Ready… ${n - 30}`; audio.beep('tick'); return; }
      if (n === 30) { audio.beep('go'); audio.say('Go'); }
      clock.textContent = `${n}s`;
      if (n === 10) audio.say('Ten seconds');
      if (n <= 3 && n > 0) audio.beep('tick');
      if (n <= 0) { clearInterval(iv); audio.beep('end'); audio.say('Stop. Enter your count.'); clock.textContent = 'Done: enter your count'; $('#sts', sheet).focus(); }
    }, 1000);
  });
  // balance stopwatches
  sheet.querySelectorAll('[data-sw]').forEach((b) => {
    let t0 = 0, iv = 0;
    b.addEventListener('click', () => {
      const inp = $('#' + b.dataset.sw, sheet);
      audio.unlock();
      if (!t0) {
        t0 = Date.now(); b.textContent = 'Stop'; audio.beep('go');
        iv = setInterval(() => {
          const s = Math.min(60, Math.floor((Date.now() - t0) / 1000));
          inp.value = s;
          if (s >= 60) { clearInterval(iv); t0 = 0; b.textContent = 'Start'; audio.beep('done'); }
        }, 200);
      } else { clearInterval(iv); inp.value = Math.min(60, Math.round((Date.now() - t0) / 1000)); t0 = 0; b.textContent = 'Start'; audio.beep('end'); }
    });
  });
  $('#saveCheck', sheet).addEventListener('click', () => {
    const num = (id) => { const v = $('#' + id, sheet)?.value; return v === '' || v == null ? null : Number(v); };
    const ci = { date: today(), phase: state.phase, sts: num('sts'), balR: num('balR'), balL: num('balL'), ext: num('ext'), flex: num('flex'),
      pushups: num('pushups'), givingWay: yn.givingWay ?? null, stepdown: yn.stepdown ?? null, lateral: num('lateral'), overall: num('overall') };
    store.update((s) => { s.checkins.push(ci); });
    closeOverlay();
    if (ci.givingWay && state.phase > 1) {
      if (confirm('The knee gave way since the last check-in. The safest move is to step back one phase for now. Step back?')) {
        setPhase(state.phase - 1);
      }
      toast('Giving-way episodes are worth getting checked by a clinician.');
    }
    if (onSaved) onSaved(ci); else if (evaluatePhase(state).ready) showPhaseReview();
  });
}

function setPhase(p) {
  store.update((s) => { s.phase = p; s.phaseStart = today(); s.phaseHistory.push({ phase: p, date: today() }); });
  render();
}

function showPhaseReview() {
  const ev = evaluatePhase(state);
  const sheet = openOverlay(`
    <button class="icon-btn close" data-close aria-label="Close">✕</button>
    <div class="eyebrow">Phase ${state.phase} → ${state.phase + 1}</div>
    <h2>${ev.maxed ? 'Final phase' : `Ready for ${PHASES[state.phase + 1].name}?`}</h2>
    ${ev.maxed ? '<p>You are in the last phase. Keep building load gradually.</p>' : `<p class="muted">${esc(PHASES[state.phase + 1].goal)}</p>${criteriaList(ev)}
    ${ev.ready ? '<button class="btn primary block" id="advance">Move up to Phase ' + (state.phase + 1) + '</button>' : '<p class="fine">Keep going: the app re-checks after every check-in and logged workout.</p>'}`}
  `);
  sheet.querySelector('[data-close]').addEventListener('click', closeOverlay);
  $('#advance', sheet)?.addEventListener('click', () => { setPhase(state.phase + 1); closeOverlay(); toast(`Welcome to Phase ${state.phase}: ${PHASES[state.phase].name}`); });
}

function criteriaList(ev) {
  return `<ul class="criteria">${ev.checks.map((c) => `<li class="${c.ok ? 'ok' : ''}"><span class="mark">${c.ok ? '✓' : '○'}</span><span>${esc(c.label)}</span><span class="muted">${esc(c.val)}</span></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- onboarding
function showOnboarding() {
  main.innerHTML = '';
  const sheet = openOverlay(`
    <div class="eyebrow">Welcome</div>
    <h2>Your weekly plan</h2>
    <p><b>Weekdays:</b> a 15-minute <b>morning</b> session that leans on strength and a 15-minute <b>evening</b> session of standing cardio, mobility and knee rehab. No bike on weekdays.</p>
    <p><b>Weekends:</b> one 30-minute session each day. Saturday is strength plus bike intervals; Sunday is a longer ride plus mobility. Press start and follow the voice; every session ends right on time.</p>
    <h3>How it progresses</h3>
    <p>Four phases: <b>Foundation → Build → Strengthen & Stabilize → Resilience</b>. You move up when your check-in numbers and pain levels say you're ready, not by the calendar. Every 4th week is lighter so you recover and adapt. Exercises rotate every two weeks.</p>
    <h3>Knee rules</h3>
    <ul class="rules">
      <li><b>Pain during exercise up to 3/10 is OK</b> if it settles by the next morning.</li>
      <li><b>5/10 or more</b>, or worse the next morning → the app gives you easy-knee days automatically.</li>
      <li><b>Stop and get the knee checked</b> if it swells noticeably, locks or catches, or gives way.</li>
      <li>No kneeling anywhere in this program. No pivoting on the right knee.</li>
    </ul>
    <p class="fine">This app is built on current published exercise-therapy approaches for ACL and meniscus injuries managed without surgery, but it isn't a medical assessment. If you can, have a physical therapist look over the knee once.</p>
    <h3>Podcasts</h3>
    <p>Start your podcast first, then open this app. Cues are designed to play over it. Try the "Test cues" button in Settings once.</p>
    <button class="btn primary block" id="obStart">Do my baseline check-in</button>
    <button class="btn ghost block" id="obSkip">Skip for now, start at Phase 1</button>
  `, 'onboard');
  const finish = () => { store.update((s) => { s.onboarded = true; s.startDate = today(); s.phaseStart = today(); }); };
  $('#obSkip', sheet).addEventListener('click', () => { finish(); closeOverlay(); });
  $('#obStart', sheet).addEventListener('click', () => {
    finish();
    showCheckin((ci) => {
      const c = CRITERIA[1];
      const meets = (ci.sts ?? 0) >= c.sts && (ci.balR ?? 0) >= c.balR && (ci.ext ?? 0) >= c.ext && (ci.flex ?? 0) >= c.flex && ci.givingWay === false;
      if (meets && confirm(`Your baseline already meets the Phase 1 targets (sit-to-stand ${ci.sts}, right balance ${ci.balR}s). Start at Phase 2: Build? (Choose Cancel to start with two weeks of Foundation.)`)) setPhase(2);
      else render();
    });
  });
}

// ---------------------------------------------------------------- progress
function renderProgress() {
  const d = today();
  const monday = addDays(d, -dow(d));
  const weekDone = state.sessions.filter((s) => s.completedPct >= 80 && daysBetween(monday, s.date) >= 0 && daysBetween(monday, s.date) < 7);
  const weekKeys = new Set(weekDone.map((s) => s.key));
  const total = state.sessions.filter((s) => s.completedPct >= 80);
  const minutes = Math.round(state.sessions.reduce((a, s) => a + (s.seconds || 0), 0) / 60);
  // streak: consecutive days (ending today or yesterday) with at least one done session
  const doneDays = new Set(total.map((s) => s.date));
  let streak = 0; let cur = doneDays.has(d) ? d : addDays(d, -1);
  while (doneDays.has(cur)) { streak++; cur = addDays(cur, -1); }
  const ev = evaluatePhase(state);

  // daily series
  const byDay = (field) => {
    const m = new Map();
    state.sessions.forEach((s) => { if (s[field] == null) return; const a = m.get(s.date) || []; a.push(s[field]); m.set(s.date, a); });
    return [...m.entries()].sort().slice(-30).map(([x, a]) => ({ x, y: a.reduce((p, q) => p + q, 0) / a.length }));
  };
  const ck = (f) => state.checkins.filter((c) => c[f] != null).map((c) => ({ x: c.date, y: c[f] }));

  main.innerHTML = `
    <header class="hero"><h1>Progress</h1></header>
    <section class="tiles">
      <div class="tile"><b>${weekKeys.size}<small>/${SESSIONS_PER_WEEK}</small></b><span>this week</span></div>
      <div class="tile"><b>${streak}</b><span>day streak</span></div>
      <div class="tile"><b>${minutes}</b><span>total minutes</span></div>
    </section>
    <section class="card">
      <div class="eyebrow">Phase ${state.phase} of 4 · since ${parseISO(state.phaseStart).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>
      <h2>${PHASES[state.phase].name}</h2>
      <p class="muted">${esc(PHASES[state.phase].goal)}</p>
      ${ev.maxed ? '' : `<div class="card-title">To reach Phase ${state.phase + 1}</div>${criteriaList(ev)}`}
      ${ev.ready ? '<button class="btn primary block" data-go="phase">Move up</button>' : ''}
      <button class="btn block" data-go="checkin">Do a check-in</button>
    </section>
    <section class="card"><div class="card-title">Knee pain during workouts <span class="muted">(daily average, 0–10)</span></div><div id="chPain"></div></section>
    <section class="card"><div class="card-title">30-second sit-to-stand</div><div id="chSts"></div></section>
    <section class="card"><div class="card-title">Single-leg balance <span class="muted">(seconds)</span></div><div id="chBal"></div></section>
    <section class="card"><div class="card-title">Knee range vs. left knee <span class="muted">(%)</span></div><div id="chRom"></div></section>
    <section class="card"><div class="card-title">Effort <span class="muted">(daily average, 1–10)</span></div><div id="chRpe"></div></section>
    <section class="card"><div class="card-title">History</div>${historyList()}</section>
  `;
  lineChart($('#chPain'), { series: [{ name: 'Knee pain', points: byDay('painDuring') }], yMin: 0, yMax: 10, ref: { y: 3, label: 'OK zone ≤ 3' } });
  lineChart($('#chSts'), { series: [{ name: 'Stands', points: ck('sts') }], yMin: 0, yMax: Math.max(20, ...ck('sts').map((p) => p.y + 2)) });
  lineChart($('#chBal'), { series: [{ name: 'Right', points: ck('balR') }, { name: 'Left', points: ck('balL') }], yMin: 0, yMax: 60, unit: 's' });
  lineChart($('#chRom'), { series: [{ name: 'Straighten', points: ck('ext') }, { name: 'Bend', points: ck('flex') }], yMin: 40, yMax: 100, unit: '%' });
  lineChart($('#chRpe'), { series: [{ name: 'Effort', points: byDay('rpe') }], yMin: 0, yMax: 10 });
  main.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => (b.dataset.go === 'phase' ? showPhaseReview() : showCheckin())));
}

function historyList() {
  const xs = [...state.sessions].reverse().slice(0, 30);
  if (!xs.length) return '<p class="muted">Your finished workouts will show up here.</p>';
  return `<ul class="history">${xs.map((s) => `<li>
    <div><b>${esc(TEMPLATES[s.template]?.title || s.template)}</b><div class="muted">${parseISO(s.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${{ am: 'AM', pm: 'PM', day: '30 min' }[s.slot] || s.slot}${s.easy ? ' · easy-knee' : ''}</div>${s.notes ? `<div class="note">${esc(s.notes)}</div>` : ''}</div>
    <div class="hstats">${s.completedPct < 100 ? `<span>${s.completedPct}%</span>` : '<span>✓</span>'}${s.rpe != null ? `<span>Effort ${s.rpe}</span>` : ''}${s.painDuring != null ? `<span>Pain ${s.painDuring}</span>` : ''}</div>
  </li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- library
const CATS = [
  ['all', 'All'], ['rehab', 'Knee rehab'], ['lower', 'Legs & hips'], ['upper', 'Upper body'], ['core', 'Core'], ['mob', 'Mobility'], ['bike', 'Bike & cardio'],
];
function inCat(e, c) {
  const t = e.tags;
  return c === 'all' || (c === 'rehab' && (t.includes('rehab') || t.includes('quad') || t.includes('balance')))
    || (c === 'lower' && ['squat', 'single', 'hinge', 'glute', 'hipab', 'calf', 'ham', 'lateral', 'plyo'].some((x) => t.includes(x)))
    || (c === 'upper' && ['push', 'pull', 'arms', 'shoulder'].some((x) => t.includes(x)))
    || (c === 'core' && t.includes('core'))
    || (c === 'mob' && ['mob', 'roll', 'stretch', 'rom', 'cool', 'warm'].some((x) => t.includes(x)))
    || (c === 'bike' && (t.includes('bike') || t.includes('cardio')));
}
function renderLibrary() {
  const list = ALL.filter((e) => inCat(e, libFilter));
  main.innerHTML = `
    <header class="hero"><h1>Exercises</h1><p class="muted">${ALL.length} moves. Tap one to see it move.</p></header>
    <div class="chips-scroll">${CATS.map(([k, l]) => `<button class="fchip ${k === libFilter ? 'on' : ''}" data-cat="${k}">${l}</button>`).join('')}</div>
    <div class="grid">${list.map((e) => {
      const now = e.ph[0] <= state.phase && state.phase <= e.ph[1];
      return `<button class="excard ${now ? '' : 'later'}" data-ex="${e.id}">${staticSvg(e)}<span>${esc(e.name)}</span><small>${now ? 'In your current phase' : e.ph[0] > state.phase ? `From phase ${e.ph[0]}` : 'Earlier phase'}</small></button>`;
    }).join('')}</div>`;
  main.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { libFilter = b.dataset.cat; renderLibrary(); }));
  main.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => showExercise(b.dataset.ex)));
}

// ---------------------------------------------------------------- settings
function renderSettings() {
  const st = state.settings;
  const vs = audio.voices();
  main.innerHTML = `
    <header class="hero"><h1>Settings</h1></header>
    <section class="card">
      <div class="card-title">Audio cues</div>
      <label class="toggle-row"><span>Spoken coaching</span><input type="checkbox" id="sVoice" ${st.voice ? 'checked' : ''}></label>
      <label class="toggle-row"><span>Countdown beeps</span><input type="checkbox" id="sBeeps" ${st.beeps ? 'checked' : ''}></label>
      <label class="row"><span>With a podcast playing</span>
        <select id="sMode">
          <option value="ambient" ${st.audioMode === 'ambient' ? 'selected' : ''}>Mix over it (recommended)</option>
          <option value="transient" ${st.audioMode === 'transient' ? 'selected' : ''}>Briefly lower the podcast</option>
          <option value="auto" ${st.audioMode === 'auto' ? 'selected' : ''}>System default</option>
        </select></label>
      <label class="row"><span>Voice</span><select id="sVoiceName"><option value="">Automatic</option>${vs.map((v) => `<option ${v.name === st.voiceName ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <label class="row"><span>Speaking speed <output id="rateOut">${st.rate.toFixed(1)}×</output></span><input type="range" id="sRate" min="0.8" max="1.3" step="0.1" value="${st.rate}"></label>
      <button class="btn block" id="testAudio">Test cues</button>
      <p class="fine">Start a podcast, come back here and tap Test. If the podcast pauses, try the other "With a podcast playing" option. In "Mix" mode the ring/silent switch mutes the cues: keep it on ring.</p>
    </section>
    <section class="card">
      <div class="card-title">Program</div>
      <label class="row"><span>Current phase</span><select id="sPhase">${[1, 2, 3, 4].map((p) => `<option value="${p}" ${p === state.phase ? 'selected' : ''}>${p} · ${PHASES[p].name}</option>`).join('')}</select></label>
      <label class="row"><span>Program start date</span><input type="date" id="sStart" value="${state.startDate}"></label>
      <p class="fine">The start date sets which week of the 4-week cycle you're in (every 4th week is lighter).</p>
    </section>
    <section class="card">
      <div class="card-title">Your data</div>
      <p class="fine">Everything is stored on this phone only. Export a backup now and then.</p>
      <button class="btn block" id="exportBtn">Export backup</button>
      <label class="btn block filebtn">Import backup<input type="file" id="importFile" accept="application/json,.json"></label>
      <button class="btn danger block" id="resetBtn">Erase everything</button>
    </section>
    <section class="card about">
      <div class="card-title">What this program is built on</div>
      <ul>
        <li><b>Non-surgical ACL & meniscus care:</b> large trials found structured, progressive exercise therapy is a valid first-line treatment for many people. The core is quad and hamstring strength plus balance and neuromuscular control.</li>
        <li><b>ACL-friendly loading:</b> early on, closed-chain moves (feet on the floor) and seated knee extension limited to 90–45°, plenty of hamstring work, and a gradual return of depth, single-leg, sideways and impact work.</li>
        <li><b>Pain-monitoring model:</b> pain during exercise up to about 3/10 that settles by the next morning is acceptable; more than that and the load comes down.</li>
        <li><b>Criteria-based progression:</b> phases advance on measured function (sit-to-stand, balance, range of motion, pain), not the calendar.</li>
        <li><b>Short bouts work:</b> two 15-minute sessions a day add up to about 3.5 hours a week, above the general activity guidelines. Short, hard bike intervals like 30/30 and 10-20-30 build fitness efficiently.</li>
        <li><b>Progressive overload with planned deloads:</b> work time, load and difficulty rise over 3 weeks, then a lighter 4th week.</li>
      </ul>
      <p class="fine">Not medical advice. See a clinician for swelling, locking, giving way, night pain, or pain that keeps building.</p>
    </section>`;
  const set = (fn) => { store.update((s) => fn(s.settings)); audio.configure(state.settings); };
  $('#sVoice').addEventListener('change', (e) => set((s) => (s.voice = e.target.checked)));
  $('#sBeeps').addEventListener('change', (e) => set((s) => (s.beeps = e.target.checked)));
  $('#sMode').addEventListener('change', (e) => set((s) => (s.audioMode = e.target.value)));
  $('#sVoiceName').addEventListener('change', (e) => set((s) => (s.voiceName = e.target.value)));
  $('#sRate').addEventListener('input', (e) => { set((s) => (s.rate = Number(e.target.value))); $('#rateOut').textContent = Number(e.target.value).toFixed(1) + '×'; });
  $('#testAudio').addEventListener('click', () => {
    audio.configure(state.settings); audio.unlock();
    audio.beep('tick'); setTimeout(() => audio.beep('tick'), 500); setTimeout(() => audio.beep('go'), 1000);
    setTimeout(() => audio.say('Rest. Next up: goblet squat to the chair, 10 pounds. Ten seconds.'), 1400);
  });
  $('#sPhase').addEventListener('change', (e) => { setPhase(Number(e.target.value)); toast(`Phase set to ${e.target.value}`); });
  $('#sStart').addEventListener('change', (e) => { if (e.target.value) store.update((s) => { s.startDate = e.target.value; }); });
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const file = new File([blob], `dt-workouts-backup-${today()}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file] }).catch(() => {});
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); }
  });
  $('#importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { store.importJSON(await f.text()); state = store.get(); toast('Backup restored'); render(); } catch (err) { alert(err.message); }
  });
  $('#resetBtn').addEventListener('click', () => {
    if (confirm('Erase all workouts, check-ins and settings on this phone? This cannot be undone.')) { store.reset(); state = store.get(); render(); }
  });
}

// ---------------------------------------------------------------- boot
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// re-render at midnight / when returning to the app on a new day
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== lastDay && overlay.hidden) { lastDay = today(); render(); }
});
