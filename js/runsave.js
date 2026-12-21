// 途中セーブ：遊んでいる途中の状態を、ブラウザ（localStorage の yamiyo.run）に数秒ごとに残す。
// 開始画面に「続きから」が出る。脱出したとき、捕まったとき、新しく始めたときに消える。
// 怪異は、続きから始めると新しい場所に出なおす（追加の怪異の種類は同じ）。ゆかは、ついてきている途中ならそのまま続く
import { $, EXITS, openCells, LOCKS, lockedCells, relockAll, unlock } from './map.js';
import { G, p } from './state.js';
import { begin } from './player.js';
import { renderMemo, renderHp } from './shop.js';
import { placeTargets } from './target.js';
import { keys as keyItems } from './keys.js';
import { items, renderInv } from './items.js';
import { yuka } from './yuka.js';
import { renderWhistle } from './carry.js';
import { spawnMonster, resetPath } from './monster.js';
import { fmt } from './save.js';

const KEY = 'yamiyo.run', EVERY = 3;
function loadRun() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.v === 1 ? s : null; } catch (e) { return null; } }
function clearRun() { try { localStorage.removeItem(KEY); } catch (e) {} }
function collect() {
  return {
    v: 1, at: Date.now(), start: G.startName, exit: G.exitName, extra: G.extra, extraBack: G.extraBack, potsu: G.potsu, tonight: G.tonight, carry: G.carry, whistleLeft: G.whistleLeft, whistleT: G.whistleT, batCap: G.batCap,
    elapsed: (performance.now() - G.startTime) / 1000,
    p: G.ikai ? [2.5, 19.6, Math.PI] : [p.x, p.z, p.yaw],   // 異界のあみだの中で止めたら、抜けた所（ベーカリーの裏の扉の売場側）から
    hp: G.hp, paid: G.paid, medPaid: !!G.medPaid, room: G.room,
    list: G.list.map(i => ({ k: i.k, name: i.name, got: i.got, cell: i.cell })),
    keys: [...G.keys], unlocked: Object.entries(LOCKS).filter(([, l]) => !l.cells.some(([x, y]) => lockedCells.has(x + ',' + y))).map(([n]) => n),
    keyPos: Object.fromEntries(Object.entries(keyItems).map(([id, k]) => [id, k.pos])),
    items: items.map(i => [i.x, i.z, i.got]), inv: G.inv, battery: G.battery, flashOn: G.flashOn,
    yuka: { used: yuka.used, state: yuka.state, x: yuka.x, z: yuka.z, away: yuka.away, escort: yuka.escort, lost: yuka.lost },
  };
}
function saveRun() { if (G.state !== 'play' && G.state !== 'carried') return; try { localStorage.setItem(KEY, JSON.stringify(collect())); } catch (e) {} }
function resume() {
  const s = loadRun(); if (!s) return;
  begin(s.start, { exit: s.exit, extra: s.extra, extraBack: s.extraBack, potsu: !!s.potsu, carry: s.carry || '', tonight: s.tonight || '' });
  p.x = s.p[0]; p.z = s.p[1]; p.yaw = s.p[2];
  G.startTime = performance.now() - s.elapsed * 1000;
  G.hp = s.hp; renderHp();
  G.list = s.list; placeTargets(G.list);
  G.medPaid = !!s.medPaid; if (s.room) Object.assign(G.room, s.room);   // 薬品レジの会計、場所のギミックの残り回数（js/rooms.js）
  G.paid = s.paid; if (G.paid) EXITS[G.exitName].cells.forEach(([x, y]) => openCells.add(x + ',' + y));
  G.keys = new Set(s.keys); relockAll(); s.unlocked.forEach(n => LOCKS[n] && unlock(n)); resetPath();
  for (const [id, pos] of Object.entries(s.keyPos)) { const k = keyItems[id]; if (!k || !pos) continue; k.pos = pos; k.group.position.set(...pos); }
  s.items.forEach(([x, z, got], i) => { const it = items[i]; if (!it) return; it.x = x; it.z = z; it.got = got; it.holder.position.set(x, 0, z); });
  G.inv = s.inv; G.battery = s.battery; G.flashOn = s.flashOn; G.batCap = s.batCap || 90; renderInv();
  if (G.carry === 'whistle') { G.whistleLeft = s.whistleLeft ?? 1; G.whistleT = s.whistleT || 0; renderWhistle(); }
  Object.assign(yuka, { used: s.yuka.used });
  if (s.yuka.state === 'lost') Object.assign(yuka, { state: 'lost', x: s.yuka.x, z: s.yuka.z, lost: Math.min(s.yuka.lost || 0, 45), cryT: 0 });
  else if (s.yuka.state === 'saved') Object.assign(yuka, { state: 'saved', x: s.yuka.x, z: s.yuka.z });
  else if (s.yuka.state === 'follow' || s.yuka.state === 'melt') Object.assign(yuka, { state: 'follow', x: p.x, z: p.z + 1.5, away: Math.min(s.yuka.away, 20), escort: s.yuka.escort });
  spawnMonster();   // のっぺりは、いまの場所から離れた所に出なおす
  renderMemo();
}
// 開始画面の「続きから」ボタン
function refreshContinue() {
  const s = loadRun(), b = $('goC');
  if (!s) { b.style.display = 'none'; return; }
  const n = s.list.filter(i => i.got).length;
  b.style.display = ''; b.innerHTML = `続きから<small>${fmt(s.elapsed)}・メモ ${n}/${s.list.length}・体力 ${'♥'.repeat(Math.max(0, s.hp))}${s.keys.length ? '・🔑' + s.keys.length : ''}</small>`;
}
$('goC').addEventListener('click', e => { e.stopPropagation(); resume(); });
setInterval(saveRun, EVERY * 1000);
addEventListener('pagehide', saveRun);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveRun(); });
refreshContinue();
export { loadRun, saveRun, clearRun, resume, refreshContinue };
