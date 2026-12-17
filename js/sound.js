// 音（仮の合成音、答え21）。WebAudio で、その場で作る。最初に画面かキーを押したときに鳴らせるようになる
import { p } from './state.js';

let ac = null, noiseBuf = null;
function audio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
addEventListener('pointerdown', audio); addEventListener('keydown', audio);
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
  src.connect(f).connect(g); (pn ? g.connect(pn) : g).connect(a.destination);
  src.start(t, Math.random() * 0.8, dur + 0.03);
}
// 低い音（落ちた音、ドン）
function thud(vol = 0.6) {
  const a = audio(); if (!a || a.state !== 'running') return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.32);
  burst({ vol: vol * 0.5, freq: 400, q: 0.7, dur: 0.12 });
}
export { audio, spatial, burst, thud };
