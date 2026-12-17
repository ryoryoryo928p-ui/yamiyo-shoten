// 音（仮の合成音、答え21）。WebAudio で、その場で作る。最初に画面かキーを押したときに鳴らせるようになる
import { p } from './state.js';
import { quiet } from './tonight.js';

let ac = null, noiseBuf = null, master = null;
let muted = (() => { try { return localStorage.getItem('yamiyo.mute') === '1'; } catch (e) { return false; } })();
// iPhone の Safari 対策（音が出ない原因は2つ）：
//  1. 音は、タッチが終わったとき（touchend／click）に許可されるので、pointerdown だけでは鳴らない → いくつかのイベントで試す
//  2. 本体の消音スイッチ（サイレント）が入っていると、WebAudio は鳴らない → 無音の <audio> を流して「メディア再生」の扱いにする
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
let keep = null;
function keepPlaying() {
  if (keep) { if (keep.paused) keep.play().catch(() => {}); return; }
  try {
    const n = 4000, rate = 8000, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
    const w = (o, t) => [...t].forEach((c, i) => b[o + i] = c.charCodeAt(0));
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    b.fill(128, 44);   // 8bit の無音
    keep = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); keep.loop = true; keep.volume = 0.01; keep.setAttribute('playsinline', '');
    keep.play().catch(() => { keep = null; });
  } catch (e) { keep = null; }
}
function audio() {
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    master = ac.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ac.destination);
    ac.onstatechange = () => { if (ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {}); };
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
  return ac;
}
// 最初のタッチやキーで、音を鳴らせるようにする（鳴るまで、毎回試す）
function unlock() {
  audio(); keepPlaying();
  if (ac && ac.state === 'running') {
    // 無音を1回鳴らす（iPhone で、これがないと次の音が出ないことがある）
    try { const o = ac.createBufferSource(); o.buffer = ac.createBuffer(1, 1, 22050); o.connect(ac.destination); o.start(0); } catch (e) {}
  }
}
for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']) addEventListener(t, unlock, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && ac.state !== 'running') ac.resume().catch(() => {}); });
function noise(a) {
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  return noiseBuf;
}
// プレイヤーから見た音の大きさ（0〜1）と左右（-1〜1）
function spatial(x, z, range) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  const vol = Math.max(0, 1 - d / range) ** 1.5;
  const pan = d > 0.01 ? (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / d : 0;
  return { vol, pan: Math.max(-1, Math.min(1, pan)) };
}
// 短い雑音（カサカサ、足音などのもと）
function burst({ vol = 0.3, pan = 0, freq = 3000, q = 2, dur = 0.05, at = 0, type = 'bandpass' }) {
  const a = audio(); if (!a || a.state !== 'running' || vol <= 0.001) return;
  const src = a.createBufferSource(); src.buffer = noise(a);
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(), t = a.currentTime + at;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const pn = a.createStereoPanner ? a.createStereoPanner() : null; if (pn) pn.pan.value = pan;
  src.connect(f).connect(g); (pn ? g.connect(pn) : g).connect(master);
  src.start(t, Math.random() * 0.8, dur + 0.03);
}
// 低い音（落ちた音、ドン）
function thud(vol = 0.6) {
  const a = audio(); if (!a || a.state !== 'running') return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.32);
  burst({ vol: vol * 0.5, freq: 400, q: 0.7, dur: 0.12 });
}
// 音を消す／出す（左下の 🔊、V キー）。ブラウザに覚えておく
function setMuted(v) { muted = v; try { localStorage.setItem('yamiyo.mute', v ? '1' : '0'); } catch (e) {} if (master) master.gain.value = v ? 0 : 1; }
const isMuted = () => muted;
const out = () => master;
// 短い音（ピッ、チャイムなど）
function tone({ freq = 880, type = 'sine', dur = 0.15, vol = 0.15, at = 0, slide = 1, pan = 0 }) {
  const a = audio(); if (!a || a.state !== 'running') return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const pn = a.createStereoPanner ? a.createStereoPanner() : null; if (pn) pn.pan.value = pan;
  o.connect(g); (pn ? g.connect(pn) : g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
// 効果音（SE）
const SFX = {
  step: o => burst({ vol: (o.run ? 0.1 : o.sneak ? 0.025 : 0.06) * (quiet() ? 2.5 : 1), freq: o.back ? 260 : 380, q: 0.9, dur: 0.06, type: 'lowpass' }),
  take: () => { burst({ vol: 0.12, freq: 2500, q: 0.6, dur: 0.12 }); tone({ freq: 660, dur: 0.08, vol: 0.06, at: 0.05 }); },
  key: () => { tone({ freq: 1318, dur: 0.25, vol: 0.08 }); tone({ freq: 1760, dur: 0.35, vol: 0.07, at: 0.08 }); tone({ freq: 2637, dur: 0.3, vol: 0.04, at: 0.16 }); },
  unlock: () => { burst({ vol: 0.25, freq: 900, q: 3, dur: 0.04 }); burst({ vol: 0.3, freq: 300, q: 1, dur: 0.12, at: 0.08, type: 'lowpass' }); },
  pay: () => { tone({ freq: 1800, type: 'square', dur: 0.09, vol: 0.05 }); tone({ freq: 988, dur: 0.3, vol: 0.06, at: 0.35 }); tone({ freq: 784, dur: 0.45, vol: 0.06, at: 0.6 }); },
  pick: () => { tone({ freq: 520, dur: 0.07, vol: 0.07 }); tone({ freq: 780, dur: 0.09, vol: 0.06, at: 0.06 }); },
  whistle: () => { for (const [f, d] of [[2650, 0], [2740, 0.02]]) { tone({ freq: f, type: 'sine', dur: 0.9, vol: 0.12, at: d, slide: 0.96 }); tone({ freq: f * 2, type: 'sine', dur: 0.9, vol: 0.03, at: d }); } burst({ vol: 0.12, freq: 5200, q: 2, dur: 0.9 }); },
  click: () => burst({ vol: 0.15, freq: 3000, q: 4, dur: 0.02 }),
  swap: () => { burst({ vol: 0.15, freq: 2200, q: 4, dur: 0.02 }); burst({ vol: 0.15, freq: 1600, q: 4, dur: 0.02, at: 0.12 }); },
  heal: () => [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.25, vol: 0.05, at: i * 0.08 })),
  hurt: () => { thud(0.8); burst({ vol: 0.3, freq: 1200, q: 0.5, dur: 0.25 }); tone({ freq: 140, type: 'sawtooth', dur: 0.4, vol: 0.08, slide: 0.5 }); },
  caught: () => [98, 104, 147, 156].forEach(f => tone({ freq: f, type: 'sawtooth', dur: 2.2, vol: 0.06, slide: 0.7 })),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 1.6, vol: 0.05, at: i * 0.12 })),
};
function sfx(name, o = {}) { const f = SFX[name]; if (f) f(o); }
export { audio, spatial, burst, thud, tone, sfx, setMuted, isMuted, out };
