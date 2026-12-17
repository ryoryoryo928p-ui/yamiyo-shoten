// 持ち込みアイテム：開始画面で1つ選ぶ（選ばなくてもよい）。選んだものは、ブラウザに覚えておく
// 1 高価な懐中電灯：最初の電池が2倍もつ（180秒）
// 2 マイバッグ：持ち物の枠が1つ増える（3 → 4）
// 3 安全第一：体力が1つ増える
// 4 ランニングシューズ：歩く・走る・忍び足が、すべて1.2倍の速さ（案：「120%」は、元の速さの120%と受け取った）
// 5 ホイッスル：1回だけ使える。使うと、すべての怪異が10秒止まる（PC は Q キー、スマホは右の📣）。どろどろさんに掴まれていても外れる
// 持ち込みは、旧出入口（左の出入口）の鍵を1度でも拾ったあとに使える。それまでは、選べない（選んだものを覚えていても、使われない）
import { $, leftUnlocked } from './map.js';
import { G } from './state.js';
import { sfx } from './sound.js';
import { toast } from './shop.js';
import { batMul } from './tonight.js';

const BATTERY_SEC = 90, LIGHT_MUL = 2, WHISTLE_SEC = 10;
const CARRY = [
  { id: '', icon: '✕', name: 'なし', info: '何も持ち込まない。' },
  { id: 'light', icon: '🔦', name: '高価な懐中電灯', info: '最初に入っている電池が、ふつうの2倍もつ（180秒）。' },
  { id: 'bag', icon: '🎒', name: 'マイバッグ', info: '落ちているアイテムを、1つ多く持てる（枠が4つ）。' },
  { id: 'vest', icon: '🦺', name: '安全第一', info: '生地の分厚い服。体力のハートが1つ増える。' },
  { id: 'shoes', icon: '👟', name: 'ランニングシューズ', info: '歩く・走るスピードが、20%上がる。' },
  { id: 'whistle', icon: '📣', name: 'ホイッスル', info: '1回だけ使える。すべての怪異の動きを、10秒止める。' },
];
const KEY = 'yamiyo.carry';
const valid = id => CARRY.some(c => c.id === id);
let choice = (() => { try { const v = localStorage.getItem(KEY) || ''; return valid(v) ? v : ''; } catch (e) { return ''; } })();
const chosen = () => choice;
const open = () => leftUnlocked();
function setChoice(id) { if (!open()) { renderCarry(id); return; } if (!valid(id)) id = ''; choice = id; try { localStorage.setItem(KEY, id); } catch (e) {} renderCarry(); }

// 開始画面の選び方
function renderCarry(peek) {   // peek：しめているときに、押された持ち込みの説明だけ見せる
  const el = $('carry'); if (!el) return;
  const o = open(), head = $('carryHead');
  if (head) head.textContent = o ? '持ち込み（1つ選べる）' : '🔒 持ち込み（旧出入口の鍵を拾うと、使える）';
  el.innerHTML = CARRY.map(c => `<span class="cc${o && c.id === choice ? ' on' : ''}${o ? '' : ' lock'}" data-id="${c.id}"><i>${c.icon}</i>${c.name}</span>`).join('');
  const shown = o ? CARRY.find(c => c.id === choice) : CARRY.find(c => c.id === peek);
  $('carryInfo').textContent = o ? shown.info : shown ? `🔒 ${shown.info}` : '旧出入口（左の出入口）の鍵を見つけて拾うと、使えるようになる。';
}
// タップ（pointerup）で選ぶ。押した瞬間にしないのは、開始画面をスクロールする指で選んでしまわないため
$('carry').addEventListener('pointerup', e => { const s = e.target.closest('.cc'); if (!s) return; e.stopPropagation(); setChoice(s.dataset.id); sfx('click'); });
renderCarry();

// 遊び始めるとき：持ち込みを決める（続きから遊ぶときは、保存した id を渡す）
function applyCarry(id) {
  G.carry = !open() ? '' : valid(id) ? id : choice;
  G.whistleLeft = G.carry === 'whistle' ? 1 : 0; G.whistleT = 0;
  G.batCap = BATTERY_SEC * (G.carry === 'light' ? LIGHT_MUL : 1) * batMul();
  renderWhistle();
}
// ホイッスル
function useWhistle() {
  if (G.state !== 'play' || G.carry !== 'whistle' || G.whistleLeft <= 0 || G.whistleT > 0) return;
  G.whistleLeft = 0; G.whistleT = WHISTLE_SEC; G.grab = 0;
  sfx('whistle'); document.body.classList.add('frozen'); renderWhistle();
  toast('ピーーッ！　怪異の動きが、10秒止まった');
}
function renderWhistle() {
  const el = $('wh'); if (!el) return;
  const on = G.carry === 'whistle';
  el.style.display = on ? 'flex' : 'none';
  el.className = G.whistleT > 0 ? 'active' : G.whistleLeft > 0 ? 'ready' : 'used';
  el.innerHTML = G.whistleT > 0 ? `<b>${Math.ceil(G.whistleT)}</b>` : `📣<span class="n">Q</span>`;
  document.body.classList.toggle('frozen', G.whistleT > 0);
}
let lastShown = -1;
function updateWhistle(dt) {
  if (G.carry !== 'whistle') return;
  if (G.state === 'play' && G.whistleT > 0) {
    G.whistleT = Math.max(0, G.whistleT - dt);
    if (G.whistleT <= 0) { G.safeT = Math.max(G.safeT, 1.5); renderWhistle(); }   // 動き出した怪異が、すぐ当たらないように
  }
  const s = Math.ceil(G.whistleT); if (s !== lastShown) { lastShown = s; renderWhistle(); }
}
$('wh').addEventListener('pointerdown', e => { e.stopPropagation(); useWhistle(); });
addEventListener('keydown', e => { if (e.code === 'KeyQ' && !e.repeat) useWhistle(); });
export { CARRY, chosen, setChoice, applyCarry, useWhistle, updateWhistle, renderCarry, renderWhistle, BATTERY_SEC };
