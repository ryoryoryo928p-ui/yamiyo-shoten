// 声と字幕（答え21：声は合成音の仮。字幕つき）
import { $ } from './map.js';
import { audio, out } from './sound.js';

let subT = 0;
// tone：small（小さい子の声）、low（低く沈んだ声）、melt（ゆがんだ声）
function say(who, text, tone = 'small') {
  const el = $('sub'); el.innerHTML = who ? `<b>${who}</b>「${text}」` : text; el.style.opacity = 1;
  clearTimeout(subT); subT = setTimeout(() => el.style.opacity = 0, 1500 + text.length * 120);
  const a = audio(); if (!a || a.state !== 'running' || tone === 'none') return;
  // 字数に合わせて、短い音を並べる（話し声らしく、高さを少しずつ変える）
  const n = Math.min(14, Math.ceil(text.replace(/[……。、？！　\s]/g, '').length * 0.6)), base = tone === 'low' ? 330 : tone === 'melt' ? 210 : 520;
  for (let i = 0; i < n; i++) {
    const t = a.currentTime + i * 0.11, o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
    o.type = tone === 'melt' ? 'sawtooth' : 'triangle';
    const fr = base * (1 + (Math.sin(i * 1.7) * 0.12)) * (tone === 'melt' ? (1 - i / n * 0.5) : 1);
    o.frequency.setValueAtTime(fr, t); o.frequency.linearRampToValueAtTime(fr * (tone === 'low' ? 0.9 : 1.08), t + 0.09);
    f.type = 'lowpass'; f.frequency.value = tone === 'melt' ? 900 : 1800;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(f).connect(g).connect(out()); o.start(t); o.stop(t + 0.12);
  }
}
export { say };
