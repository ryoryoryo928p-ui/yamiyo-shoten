// BGM（仮の合成音、答え21）：店内は低いうなりと蛍光灯のハム、遠くでゆがんだ店内放送の音楽。
// バックヤードは、もっと暗いうなりと配管の音。怪異が近いと心臓の音が速く大きくなる
import { audio, out, tone } from './sound.js';
import { quiet } from './tonight.js';

let nodes = null, threat = 0, beatT = 0, noteT = 0, noteI = 0, dropT = 4;
// 店内放送の音楽（オリジナルの短い旋律。少し音程をゆらして、古いテープのように）
const MELODY = [0, 4, 7, 9, 7, 4, 2, 0, -1, 2, 5, 4, 2, -1, 0, null];
const BASE = 392;   // ソ
function build(a) {
  const mk = (type, f) => { const o = a.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const g = v => { const n = a.createGain(); n.gain.value = v; return n; };
  const lp = f => { const n = a.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; return n; };
  const drone = g(0), droneLp = lp(260);
  mk('sawtooth', 55).connect(droneLp); mk('sawtooth', 55.6).connect(droneLp); mk('sine', 82.4).connect(droneLp);
  droneLp.connect(drone).connect(out());
  const hum = g(0), humBp = a.createBiquadFilter(); humBp.type = 'bandpass'; humBp.frequency.value = 120; humBp.Q.value = 6;
  mk('sawtooth', 120).connect(humBp); humBp.connect(hum).connect(out());
  const muzak = g(0), muzakLp = lp(900); muzakLp.connect(muzak).connect(out());
  // 揺れ（ゆっくり音程がゆらぐ）
  const wob = mk('sine', 0.35), wobG = g(6); wob.connect(wobG);
  return { drone, droneLp, hum, muzak, muzakLp, wobG };
}
// state：'title' | 'store' | 'back' | 'over'。t：秒
function updateBgm(dt, state) {
  const a = audio(); if (!a || a.state !== 'running') return;
  if (!nodes) nodes = build(a);
  const now = a.currentTime, set = (n, v) => n.gain.setTargetAtTime(v, now, 0.8);
  let T = { title: [0.05, 0.004, 0.0], store: [0.05, 0.012, 0.03], back: [0.08, 0.003, 0.0], over: [0.02, 0, 0] }[state] || [0, 0, 0];
  if (quiet() && (state === 'store' || state === 'back')) T = [0.004, 0, 0];   // 静かな夜：音楽もうなりも、ほぼ消える
  set(nodes.drone, T[0] * (1 + threat * 0.6)); set(nodes.hum, T[1]); set(nodes.muzak, T[2] * (1 - threat * 0.7));
  nodes.droneLp.frequency.setTargetAtTime(state === 'back' ? 180 : 260 + threat * 300, now, 0.5);
  // 店内放送の音楽：0.55秒ごとに1音
  noteT -= dt;
  if (noteT <= 0 && T[2] > 0) {
    noteT = 0.55; const n = MELODY[noteI++ % MELODY.length];
    if (n !== null) {
      const f = BASE * 2 ** (n / 12) * (1 + (Math.random() - .5) * 0.012), o = a.createOscillator(), g = a.createGain();
      o.type = 'triangle'; o.frequency.value = f; nodes.wobG.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.5, now + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      o.connect(g).connect(nodes.muzakLp); o.start(now); o.stop(now + 0.55);
    }
  }
  // バックヤード：ときどき配管の音（ポタ、コン）
  if (state === 'back') { dropT -= dt; if (dropT <= 0) { dropT = 3 + Math.random() * 6; tone({ freq: 900 + Math.random() * 600, dur: 0.12, vol: 0.03, slide: 0.6, pan: Math.random() * 2 - 1 }); } }
  // 心臓の音：怪異が近いほど速く大きい（ドクン、ドクン）
  if (threat > 0.05 && state !== 'over') {
    beatT -= dt;
    if (beatT <= 0) { beatT = 1.1 - threat * 0.6; const v = 0.12 + threat * 0.25; tone({ freq: 60, dur: 0.18, vol: v, slide: 0.6 }); tone({ freq: 55, dur: 0.16, vol: v * 0.7, at: 0.2, slide: 0.6 }); }
  }
}
function setThreat(v) { threat += (Math.max(0, Math.min(1, v)) - threat) * 0.1; }
export { updateBgm, setThreat };
