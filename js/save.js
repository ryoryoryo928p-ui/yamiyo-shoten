// 記録（ブラウザの localStorage に残す）：脱出した回数、いちばん速い時間、捕まった回数
// 旧出入口の鍵（yamiyo.leftUnlocked）、音を消す設定（yamiyo.mute）は、それぞれのファイルで残している
import { $, leftUnlocked } from './map.js';
import { clearRun } from './runsave.js';

const KEY = 'yamiyo.records';
function load() { try { return Object.assign({ clears: 0, best: 0, caught: 0 }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { clears: 0, best: 0, caught: 0 }; } }
function save(r) { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) {} }
const fmt = s => `${Math.floor(s / 60)}分${Math.floor(s % 60)}秒`;
// 脱出したとき。いちばん速い時間を更新したら true
function recordWin(sec) { clearRun(); const r = load(); r.clears++; const nb = !r.best || sec < r.best; if (nb) r.best = sec; save(r); return nb; }
function recordCaught() { clearRun(); const r = load(); r.caught++; save(r); }
function renderRecords() {
  const r = load(), el = $('rec'); if (!el) return;
  const parts = [`脱出 ${r.clears} 回`];
  if (r.best) parts.push(`最速 ${fmt(r.best)}`);
  parts.push(`捕まった ${r.caught} 回`);
  if (leftUnlocked()) parts.push('🔑 旧出入口の鍵（体力 ♥×4）');
  el.textContent = '記録：' + parts.join(' ／ ');
}
export { recordWin, recordCaught, renderRecords, fmt };
