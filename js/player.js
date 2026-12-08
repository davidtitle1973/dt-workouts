// The guided 15-minute player: drives the timeline, speaks cues, keeps the screen awake.
import { EX } from './exercises.js';
import { loadFor, depthNote, PHASES } from './program.js';
import { animate } from './figure.js';
import * as audio from './audio.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
const sideWord = (s) => (s === 'R' ? 'Right' : s === 'L' ? 'Left' : '');
const spoken = (t) => (t || '').replace(/(\d+) lb/g, '$1 pounds').replace(/×/g, 'by');

export function openPlayer(root, session, state, { onDone }) {
  const segs = session.segments;
  const total = session.total;
  let startTs = 0;
  let pausedAt = 0;
  let running = false;
  let idx = -1;
  let spokeAt = new Set();
  let stopAnim = () => {};
  let animKey = '';
  let wake = null;
  let timer = 0;
  let finished = false;

  root.innerHTML = `
  <div class="player" role="dialog" aria-label="Workout player">
    <div class="p-top">
      <button class="icon-btn" data-act="close" aria-label="End workout">✕</button>
      <div class="p-progress"><div class="p-bar"><i></i></div><div class="p-times"><span data-el="elapsed">0:00</span><span data-el="left">${fmt(total)} left</span></div></div>
    </div>
    <div class="p-stage">
      <div class="p-tag" data-el="tag"></div>
      <svg class="fig big" viewBox="0 10 200 150" data-el="fig"></svg>
    </div>
    <div class="p-info">
      <h2 data-el="name"></h2>
      <div class="p-chips" data-el="chips"></div>
    </div>
    <div class="p-clock">
      <svg viewBox="0 0 120 120" class="ring"><circle cx="60" cy="60" r="54" class="ring-bg"/><circle cx="60" cy="60" r="54" class="ring-fg" data-el="ring"/></svg>
      <div class="p-count" data-el="count"></div>
    </div>
    <p class="p-cue" data-el="cue"></p>
    <div class="p-controls">
      <button class="icon-btn lg" data-act="prev" aria-label="Previous">⏮</button>
      <button class="play-btn" data-act="toggle" aria-label="Start"><span data-el="playIcon">▶</span></button>
      <button class="icon-btn lg" data-act="next" aria-label="Skip">⏭</button>
    </div>
    <div class="p-upnext" data-el="upnext"></div>
  </div>`;

  const el = (n) => root.querySelector(`[data-el="${n}"]`);
  const fig = el('fig');
  const ringLen = 2 * Math.PI * 54;
  el('ring').style.strokeDasharray = `${ringLen}`;

  const elapsed = () => (running ? (Date.now() - startTs) / 1000 : (pausedAt - startTs) / 1000);
  const segAt = (t) => {
    for (let i = segs.length - 1; i >= 0; i--) if (t >= segs[i].start) return i;
    return 0;
  };

  function setAnim(exId) {
    if (animKey === exId) return;
    stopAnim();
    animKey = exId;
    const ex = EX[exId];
    if (ex) stopAnim = animate(fig, ex);
    else fig.innerHTML = '';
  }

  function chipsFor(seg, exId) {
    const out = [];
    const ex = EX[exId];
    if (!ex) return '';
    const ld = loadFor(state, exId);
    if (ld) out.push(`<span class="chip load">${ld.label}</span>`);
    if (seg.round && seg.rounds > 1) out.push(`<span class="chip">Round ${seg.round}/${seg.rounds}</span>`);
    const d = depthNote(session.phase, exId);
    if (d && seg.type === 'work') out.push(`<span class="chip warn">${d}</span>`);
    if (session.easy && ex.knee >= 1 && seg.type === 'work' && !ex.tags.includes('bike')) out.push('<span class="chip warn">Easy knee: smaller range</span>');
    return out.join('');
  }

  function enter(i, announce) {
    const seg = segs[i];
    const ex = EX[seg.ex];
    const nextEx = EX[seg.next];
    let tag = '', name = '', cue = '', chips = '';
    if (seg.type === 'work') {
      tag = seg.label || (ex.each ? `${sideWord(seg.side)} side` : seg.cool ? 'Cool-down' : seg.round ? `Round ${seg.round} of ${seg.rounds}` : ex.tags.includes('warm') || (i < 3 && ex.id === 'bike_easy') ? 'Warm-up' : session.title);
      name = ex.name;
      cue = ex.cue;
      chips = chipsFor(seg, seg.ex);
      setAnim(seg.ex);
    } else if (seg.type === 'switch') {
      tag = 'Switch sides';
      name = `${ex.name}`;
      cue = `Switch to the ${sideWord(seg.side).toLowerCase()} side.`;
      setAnim(seg.ex);
    } else {
      tag = seg.type === 'ready' ? 'Get ready' : seg.label || 'Rest';
      name = nextEx ? `Next: ${nextEx.name}` : 'Cool-down';
      cue = nextEx ? (nextEx.tips || nextEx.cue) : '';
      chips = nextEx ? chipsFor(segs.find((s) => s.start > seg.start && s.type === 'work') || seg, seg.next) : '';
      if (seg.next) setAnim(seg.next);
    }
    el('tag').textContent = tag;
    el('tag').className = `p-tag ${seg.type}`;
    el('name').textContent = name;
    el('chips').innerHTML = chips;
    el('cue').textContent = cue;
    root.querySelector('.player').dataset.type = seg.type;
    const nx = segs.slice(i + 1).find((s) => s.type === 'work' && (s.ex !== seg.ex || seg.type !== 'work'));
    el('upnext').innerHTML = nx && seg.type === 'work' ? `Then: <b>${EX[nx.ex].name}</b>` : '';

    if (!announce) return;
    const prev = segs[i - 1];
    if (seg.type === 'ready') {
      audio.say(`${session.title}. First up: ${nextEx ? nextEx.name : ''}. ${loadText(seg.next)}`);
    } else if (seg.type === 'rest') {
      const nxSeg = segs[i + 1];
      const each = nextEx?.each ? `, ${nxSeg?.dur || ''} seconds each side` : '';
      audio.say(`${seg.label ? seg.label + '. ' : 'Rest. '}Next: ${nextEx ? nextEx.name : 'cool down'}${each}. ${loadText(seg.next)}`);
    } else if (seg.type === 'switch') {
      audio.beep('go');
      audio.say(`Switch. ${sideWord(seg.side)} side.`);
    } else if (seg.type === 'work') {
      audio.beep('go');
      const fromRest = !prev || prev.type !== 'work';
      if (ex.tags.includes('bike')) audio.say(seg.voice || `${seg.label ? seg.label + '. ' : ''}${ex.voice}`);
      else if (fromRest) audio.say(`${ex.each ? sideWord(seg.side) + ' side. ' : ''}Go. ${ex.voice}`);
      else audio.say(`${ex.name}. ${ex.each ? sideWord(seg.side) + ' side. ' : ''}${ex.voice}`);
    }
  }

  function loadText(exId) {
    const ld = loadFor(state, exId);
    return ld && ld.label !== 'Bodyweight' ? spoken(`Use ${ld.label}.`) : '';
  }

  function tick() {
    if (finished) return;
    const t = elapsed();
    if (t >= total) return finish(true);
    const i = segAt(t);
    if (i !== idx) {
      idx = i;
      spokeAt = new Set();
      enter(i, running);
    }
    const seg = segs[i];
    const left = seg.start + seg.dur - t;
    const secLeft = Math.ceil(left);
    el('count').textContent = seg.dur >= 60 && secLeft > 59 ? fmt(secLeft) : String(secLeft);
    el('ring').style.strokeDashoffset = `${ringLen * (1 - left / seg.dur)}`;
    el('elapsed').textContent = fmt(t);
    el('left').textContent = `${fmt(total - t)} left`;
    root.querySelector('.p-bar i').style.width = `${(t / total) * 100}%`;
    if (!running) return;
    // countdown cues
    const once = (k, fn) => { if (!spokeAt.has(k)) { spokeAt.add(k); fn(); } };
    if (seg.type === 'work' && seg.dur >= 30 && secLeft === 10) once('10', () => audio.say(EX[seg.ex].tags.includes('bike') && /hard|sprint/.test(seg.ex) ? 'Ten seconds. Keep pushing!' : 'Ten seconds.'));
    if (seg.type === 'work' && seg.dur >= 75 && Math.abs(left - seg.dur / 2) < 0.3) once('half', () => audio.say('Halfway.'));
    if (secLeft <= 3 && secLeft >= 1 && seg.dur >= 8) once(`b${secLeft}`, () => audio.beep('tick'));
  }

  async function keepAwake() {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); } catch {}
  }
  const onVis = () => { if (document.visibilityState === 'visible' && running) { keepAwake(); tick(); } };
  document.addEventListener('visibilitychange', onVis);

  function play() {
    if (finished) return;
    audio.unlock();
    if (!startTs) startTs = Date.now();
    else startTs += Date.now() - pausedAt;
    running = true;
    el('playIcon').textContent = '❚❚';
    root.querySelector('[data-act="toggle"]').setAttribute('aria-label', 'Pause');
    keepAwake();
    idx = -1; // re-enter the current segment so its cue is spoken
    tick();
  }
  function pause() {
    running = false;
    pausedAt = Date.now();
    el('playIcon').textContent = '▶';
    root.querySelector('[data-act="toggle"]').setAttribute('aria-label', 'Resume');
    audio.stopSpeech();
    audio.say('Paused.');
  }
  function jumpTo(i) {
    i = Math.max(0, Math.min(segs.length - 1, i));
    const now = Date.now();
    const ref = running ? now : pausedAt || now;
    if (!startTs) { startTs = now; pausedAt = now; }
    startTs = ref - segs[i].start * 1000;
    idx = -1;
    tick();
  }

  function finish(complete) {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    stopAnim();
    document.removeEventListener('visibilitychange', onVis);
    try { wake?.release(); } catch {}
    const t = Math.min(total, startTs ? elapsed() : 0);
    if (complete) { audio.beep('done'); audio.say('Workout complete. Great work.'); }
    else audio.stopSpeech();
    onDone({ completedPct: complete ? 100 : Math.round((t / total) * 100), seconds: Math.round(t) });
  }

  root.querySelector('.player').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'toggle') (running ? pause : play)();
    if (a === 'next') jumpTo(idx + 1);
    if (a === 'prev') {
      const t = elapsed();
      const seg = segs[idx];
      jumpTo(t - seg.start > 3 ? idx : idx - 1);
    }
    if (a === 'close') {
      if (!startTs || confirm('End this workout early? What you did so far will be logged.')) finish(false);
    }
  });

  idx = -1;
  // initial paint (paused at 0)
  startTs = 0;
  enter(0, false);
  idx = 0;
  el('count').textContent = fmt(total);
  el('ring').style.strokeDashoffset = '0';
  timer = setInterval(tick, 200);
  return { play };
}

export { fmt };
