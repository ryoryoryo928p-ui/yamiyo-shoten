// 買い物の流れ：買い物メモ → 棚から取る → 動くセルフレジで会計 → 出入口から脱出。体力と、捕まったときの結果
import { recordWin, fmt } from './save.js';
import { sfx } from './sound.js';
import { $, blocked, EXITS, openCells, isSolid, SB, findSpot, leftUnlocked, tileAt, TAPE, W, D } from './map.js';
import { shelfCells, bakeryCells, regCells } from './store.js';
import { G, hpMax, SAFE_SEC, p } from './state.js';
import { listN } from './tonight.js';
import { touch } from './player.js';
import { spawnMonster, caught, retry } from './monster.js';
import { placeTargets } from './target.js';
import { itemAction, doItemAction, renderInv } from './items.js';
import { struggle } from './doro.js';
import { keyAction, doKeyAction, keyNames } from './keys.js';

// ---------- 本筋：買い物メモ → 棚から取る → 動くセルフレジで会計 → 出入口から脱出 ----------
const CAT_NAME = { a: 'お菓子', b: '飲料', c: '冷凍食品', d: '精肉', e: 'お惣菜', f: '日用品', g: 'お酒', h: '野菜・果物', i: 'パン', j: '水産', k: '卵', l: '乳製品', m: '調味料', o: '雑誌', q: 'ベーカリー' };
const ITEMS = { a: ['ポテトチップス', 'チョコレート'], b: ['お茶 2L', '炭酸水'], c: ['冷凍うどん', 'カップアイス'], d: ['豚こま肉', '鶏もも肉'], e: ['から揚げ弁当', 'ポテトサラダ'],
  f: ['トイレットペーパー', '歯みがき粉'], g: ['缶ビール', '日本酒'], h: ['キャベツ', 'にんじん'], i: ['食パン'], j: ['鮭の切り身', 'マグロの刺身'], k: ['卵 10個入り'],
  l: ['牛乳', 'ヨーグルト'], m: ['しょうゆ', 'マヨネーズ'], o: ['週刊誌'], q: ['焼きたてメロンパン'] };
// 薬局（n）：西出入口を解放したあと、メモの1品が薬になる回がある（MED_P）。薬は薬局の棚にあって、薬品レジ（仮2）で先に会計する
const MED = ['風邪薬', '胃薬', '目薬'], MED_P = 1 / 3;
CAT_NAME.n = '薬局';
// 怪異ごとの「捕まったときの結果」：hurt=体力が1減る（0で最初から） / steal=カゴの商品を1つ取られる（カゴが空なら最初から） / restart=すぐ最初から
const MONSTER_KIND = { name: 'のっぺり', onCatch: 'hurt' };
function renderHp() { $('hp').textContent = '体力 ' + '♥'.repeat(Math.max(0, G.hp)) + '♡'.repeat(hpMax() - Math.max(0, G.hp)); renderInv(); }   // 救急箱の「使う」の目印も合わせる
function hurtFlash() { const el = $('hurt'); el.style.transition = 'none'; el.style.opacity = 1; requestAnimationFrame(() => { el.style.transition = 'opacity .9s'; el.style.opacity = 0; }); }
// 怪異ごとのダメージ（カサカサさんなど）。少しの間は続けて受けない
function hurt(n, msg) {
  if (G.safeT > 0 || G.state !== 'play') return false;
  G.hp -= n; renderHp();
  if (G.hp <= 0) { caught(); return true; }
  toast(`${msg}……体力が減った`); hurtFlash(); sfx('hurt'); G.safeT = SAFE_SEC;
  return true;   // ダメージを与えた怪異は、このあと離れていく
}
function onCatch() {
  if (G.safeT > 0) return;
  const how = MONSTER_KIND.onCatch;
  if (how === 'hurt') {
    G.hp--; renderHp();
    if (G.hp <= 0) return caught();
    toast(`${MONSTER_KIND.name}に触れられた……体力が減った`);
  } else if (how === 'steal') {
    const got = G.list.filter(i => i.got);
    if (!got.length) return caught();
    const it = got[Math.floor(Math.random() * got.length)]; it.got = false;
    if (it.k === 'n') G.medPaid = false;                         // 薬を取られたら、薬品レジの会計もやり直し
    if (G.paid) G.paid = false;                                  // 会計後に取られたら、取り直して会計し直し
    renderMemo(); toast(`${MONSTER_KIND.name}に${it.name}を取られた`);
  } else return caught();
  hurtFlash(); sfx('hurt'); G.safeT = SAFE_SEC; spawnMonster(true);   // 怪異は離れた所へ消えて、飲料かお酒の棚から浮かび上がって出なおす。少しの間は捕まらない
}
// スタートから歩いて行ける床と、そこに面した売り場（封鎖の向こうの売り場は選ばない）
const reach = new Set();
{
  const s0 = findSpot(), q = [[Math.floor(s0.x), Math.floor(s0.z)]]; reach.add(q[0].join(','));
  while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (reach.has(k) || isSolid(nx, ny)) continue; reach.add(k); q.push([nx, ny]); } }
}
const catCells = {};
for (const [x, y, k] of [...shelfCells, ...bakeryCells.map(([x, y]) => [x, y, 'q'])]) {
  if (!ITEMS[k] || blocked.has(x + ',' + y)) continue;
  if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => reach.has((x + dx) + ',' + (y + dy)))) (catCells[k] ||= []).push([x, y]);
}
const regCell = regCells.find(c => c[2] === 'R');
// 薬局の床：テープの内側（スタートからは行けない床）。薬の棚：そこに面した薬局の棚。薬品レジ：地図の「2」
const pharmFloor = new Set();
{
  const q = [...TAPE].map(k => k.split(',').map(Number));
  while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (pharmFloor.has(k) || reach.has(k) || tileAt(nx, ny) !== '_') continue; pharmFloor.add(k); q.push([nx, ny]); } }
}
const medCells = shelfCells.filter(([x, y, k]) => k === 'n' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => pharmFloor.has((x + dx) + ',' + (y + dy)))).map(([x, y]) => [x, y]);
const medReg = []; for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (tileAt(x, y) === '2') medReg.push([x, y]);
const hasMed = () => G.list.some(i => i.k === 'n');
function newList() {
  const cats = Object.keys(catCells).sort((a, b) => Math.random() - 0.5).slice(0, listN());
  // cell：この商品を取れるマス。その売り場のマスから毎回ランダムに1つ選ぶ（近づくと点滅する）
  G.list = cats.map(k => ({ k, name: ITEMS[k][Math.floor(Math.random() * ITEMS[k].length)], got: false, cell: catCells[k][Math.floor(Math.random() * catCells[k].length)] }));
  const forceMed = G.forceMed !== undefined ? G.forceMed : Math.random() < MED_P;   // テスト用：G.forceMed = true / false
  if (leftUnlocked() && medCells.length && medReg.length && G.list.length && forceMed)
    G.list[G.list.length - 1] = { k: 'n', name: MED[Math.floor(Math.random() * MED.length)], got: false, cell: medCells[Math.floor(Math.random() * medCells.length)] };
  G.medPaid = false;
  placeTargets(G.list);
  G.paid = false; G.startTime = performance.now(); G.hp = hpMax(); G.safeT = 0; renderHp(); renderMemo();
}
function renderMemo() {
  const all = G.list.every(i => i.got);
  const n = G.list.filter(i => i.got).length, fold = $('memo').classList.contains('fold');
  $('memo').innerHTML = `<h3>買い物メモ <span class="sub">${n}/${G.list.length}</span><span class="tg">${fold ? '▼' : '▲'}</span></h3>` + G.list.map(i => `<div class="item ${i.got ? 'done' : ''}">${i.got ? '☑' : '☐'} ${i.name} <span class="sub">（${CAT_NAME[i.k]}）</span></div>`).join('')
    + (hasMed() ? `<div class="step ${G.medPaid ? 'done' : ''}">${G.medPaid ? '☑' : '☐'} 薬は薬品レジで会計 <span class="sub">（薬局）</span></div>` : '')
    + `<div class="step ${G.paid ? 'done' : ''}">${G.paid ? '☑' : '☐'} 動くセルフレジで会計 <span class="sub">（R1）</span></div>`
    + `<div class="rest ${G.paid ? '' : 'sub'}">☐ 緑の誘導灯の出口から出る</div>` + (all && !G.paid ? '<div class="rest sub">全部そろった。レジへ</div>' : '')
    + (G.keys.size ? `<div class="rest sub">🔑 ${keyNames().join('、')}</div>` : '');
}
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = 0, 1600); }
// いま近くでできること
function nearAction() {
  if (G.state !== 'play') return null;
  if (G.grab > 0) return { type: 'struggle', label: `振りほどく（あと${G.grab}回）` };   // どろどろさんに掴まれている
  for (const it of G.list) {
    if (it.got) continue;
    const [x, y] = it.cell;   // 取れるのは、点滅しているこのマスだけ
    const b = SB[x + ',' + y] || { cx: x + .5, cz: y + .5, sx: 1, sz: 1 };
    const qx = Math.max(b.cx - b.sx / 2, Math.min(p.x, b.cx + b.sx / 2)), qz = Math.max(b.cz - b.sz / 2, Math.min(p.z, b.cz + b.sz / 2));
    if (Math.hypot(p.x - qx, p.z - qz) < 1.05) return { type: 'take', it, label: `${it.name}を取る` + ((G.takeNote && G.takeNote(it)) || '') };   // にょきにょきさんの腕が押さえている（js/nyoki.js）
  }
  const ka = keyAction(); if (ka) return ka;   // 鍵を拾う、扉の鍵を開ける
  const ia = itemAction(); if (ia) return ia;  // 電池、救急箱を拾う
  const ea = G.eventAction && G.eventAction(); if (ea) return ea;   // もぐもぐさんの交換（js/mogu.js）
  const xa = G.ikaiAction && G.ikaiAction(); if (xa) return xa;   // 異界のあみだの段ボールを倒す（js/amida.js）
  const ra = G.roomAction && G.roomAction(); if (ra) return ra;   // 場所のギミック（js/rooms.js）
  // 薬品レジ：薬は、ここで先に会計する
  const med = G.list.find(i => i.k === 'n');
  if (med && !G.medPaid && medReg.some(([x, y]) => Math.hypot(p.x - x - .5, p.z - y - .5) < 1.3))
    return med.got ? { type: 'medpay', label: `${med.name}を会計する（薬品レジ）` } : { type: 'none', label: '薬品レジ：薬はここで会計する' };
  if (regCell && !G.paid && Math.hypot(p.x - regCell[0] - .5, p.z - regCell[1] - .5) < 1.3)
    return !G.list.every(i => i.got) ? { type: 'none', label: 'まだメモの物がそろっていない' }
      : med && !G.medPaid ? { type: 'none', label: `${med.name}は、先に薬局の薬品レジで会計する` } : { type: 'pay', label: '会計する' };
  return null;
}
function doAction() {
  const a = nearAction(); if (!a) return;
  if (a.type === 'take' && G.onTake && G.onTake(a.it)) return;   // にょきにょきさんの腕が押さえている商品（js/nyoki.js）
  if (a.type === 'take') { a.it.got = true; sfx('take'); toast(`${a.it.name}をカゴに入れた`); renderMemo(); }
  else if (a.type === 'key' || a.type === 'unlock') doKeyAction(a);
  else if (a.type === 'item') doItemAction(a);
  else if (a.type === 'struggle') struggle();
  else if (a.type === 'room') a.run();
  else if (a.type === 'medpay') { G.medPaid = true; sfx('pay'); toast('ピッ……薬の会計が終わった。残りはセルフレジで'); renderMemo(); }
  else if (a.type === 'pay') { G.paid = true; sfx('pay'); EXITS[G.exitName].cells.forEach(([x, y]) => openCells.add(x + ',' + y)); toast('ピッ……会計が終わった。緑の誘導灯の出口へ'); renderMemo(); G.onPaid && G.onPaid(); }   // ちかちかさん（js/chika.js）
}
function win() {
  G.state = 'win'; sfx('win'); const t = (performance.now() - G.startTime) / 1000;
  const best = recordWin(t);
  $('wintime').textContent = `かかった時間 ${fmt(t)}` + (best ? '（最速！）' : ''); $('win').style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
function updateGoal() {
  const a = nearAction();
  $('prompt').style.display = a ? 'block' : 'none';
  if (a) $('prompt').textContent = a.type === 'none' ? a.label : (touch ? '' : 'E：') + a.label;
  $('act').style.display = touch && a && a.type !== 'none' ? 'flex' : 'none';
  if (a && a.type !== 'none') $('act').textContent = a.type === 'room' ? a.btn : a.type === 'pay' || a.type === 'medpay' ? '会計' : a.type === 'unlock' ? '開ける' : a.type === 'item' ? '拾う' : a.type === 'struggle' ? '振りほどく' : a.type === 'key' ? (a.id === 'old' || a.id === 'pharm' ? '開ける' : '拾う') : '取る';
  const outs = [EXITS[G.exitName], G.dockOpen && EXITS.dock].filter(Boolean);   // 搬入口のシャッターを長押しで上げたら、そこからも出られる（js/rooms.js）
  if (G.state === 'play' && G.paid && outs.some(e => e.cells.some(([x, y]) => x === Math.floor(p.x) && y === Math.floor(p.z)))) win();
}
addEventListener('keydown', e => { if ((e.code === 'KeyE' || e.code === 'Space') && !(e.repeat && G.grab > 0)) doAction(); });   // 振りほどくのは押しっぱなしでは数えない
$('act').addEventListener('pointerdown', e => { e.stopPropagation(); doAction(); });
$('memo').addEventListener('pointerdown', e => { e.stopPropagation(); $('memo').classList.toggle('fold'); renderMemo(); });   // スマホ：タップでたたむ／ひらく
$('win').addEventListener('click', retry);

export { CAT_NAME, MED, medReg, hasMed, MONSTER_KIND, renderHp, hurt, onCatch, catCells, regCell, newList, renderMemo, toast, nearAction, doAction, win, updateGoal };
