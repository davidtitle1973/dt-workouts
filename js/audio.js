// Audio cues designed to sit on top of a podcast.
// iOS Safari 16.4+ exposes navigator.audioSession: 'ambient' mixes with other apps' audio
// instead of pausing it. Beeps use Web Audio; spoken cues use speech synthesis.

let ctx = null;
let settings = { voice: true, beeps: true, audioMode: 'ambient', rate: 1, voiceName: '' };
let voice = null;

export function configure(s) {
  settings = { ...settings, ...s };
  applySession();
  pickVoice();
}

function applySession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = settings.audioMode || 'ambient';
  } catch {}
}

function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  if (!vs.length) return;
  voice = vs.find((v) => v.name === settings.voiceName)
    || vs.find((v) => /en-US/i.test(v.lang) && /(Samantha|Ava|Allison|Susan|Zoe)/.test(v.name))
    || vs.find((v) => /^en/i.test(v.lang))
    || null;
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = pickVoice;

export function voices() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
}

// Must be called from a tap (iOS only allows audio to start inside a user gesture).
export function unlock() {
  applySession();
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    // a silent blip fully unlocks the context on iOS
    const o = ctx.createOscillator(); const g = ctx.createGain();
    g.gain.value = 0.0001; o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.02);
  } catch {}
  if (settings.voice && 'speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}

export function beep(kind = 'tick') {
  if (!settings.beeps || !ctx) return;
  const spec = { tick: [660, 0.1], go: [990, 0.28], end: [520, 0.35], done: [784, 0.5] }[kind] || [660, 0.1];
  try {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = spec[0];
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + spec[1]);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + spec[1] + 0.05);
    if (kind === 'done') { setTimeout(() => beep('go'), 220); }
  } catch {}
}

export function say(text) {
  if (!settings.voice || !text || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = settings.rate || 1;
    u.volume = 1;
    speechSynthesis.speak(u);
  } catch {}
}

export function stopSpeech() { try { speechSynthesis.cancel(); } catch {} }
