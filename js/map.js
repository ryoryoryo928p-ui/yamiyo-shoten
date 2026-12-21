// 地図と当たり判定：決まった数値、地図の読み込み、出入口、棚の箱、視線の高さ、立ち位置、当たり判定
const H = 3.0, EYE = 1.6, RAD = 0.35;   // RAD：体の当たりの半径（棚にめり込んで画面が埋まらないよう 0.28→0.35）
const SHELF = 'abcdefghijklmno';
const SOLID = new Set(['.', '#', 'R', 'X', 'N', 'H', 'K', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'q', 'r', 'S', 'Y', 'Z', ...SHELF]);
const SHELF_COL = {a:0xd9622b,b:0x3aa6a0,c:0x7fb3e6,d:0xc4435a,e:0xb58a3a,f:0x8e7fd1,g:0x8a4b2a,h:0x5aa63a,i:0xd9a35c,j:0x4f8fd9,k:0xe8dcae,l:0xa9c8e8,m:0xa8483a,n:0x3fae7a,o:0xc9569a};
const FLOOR_COL = {_:'#b9bec9', B:'#4a3d5e', T:'#33527f', C:'#2c7487', P:'#6b4a2a', D:'#3d4048', W:'#3d4048', L:'#3a3d44', '3':'#323946'};
const $ = id => document.getElementById(id);
// 場所から決まる疑似乱数（毎回同じ見た目になる）
function rnd(a, b) { let h = (Math.imul(a + 7, 374761393) + Math.imul(b + 13, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const map = await (await fetch('data/map.json')).json();
const W = map.w, D = map.h, tiles = map.tiles;
// 店の角の棚（2方向が壁に当たるマス）は、壁ぞいのケースどうしが食い込むので、角の柱（壁）にする（2026-12-19、まろ「隅の棚がおかしい」）
{
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= D) ? '.' : tiles[y][x], wallish = t => t === '#' || t === '.';
  const fix = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (!SHELF.includes(at(x, y))) continue;
    const h = wallish(at(x - 1, y)) || wallish(at(x + 1, y)), v = wallish(at(x, y - 1)) || wallish(at(x, y + 1));
    const sh = SHELF.includes(at(x - 1, y)) || SHELF.includes(at(x + 1, y)), sv = SHELF.includes(at(x, y - 1)) || SHELF.includes(at(x, y + 1));
    if (h && v && sh && sv) fix.push([x, y]);
  }
  for (const [x, y] of fix) tiles[y] = tiles[y].slice(0, x) + '#' + tiles[y].slice(x + 1);
}
const blocked = new Set(map.marks.filter(m => m.kind === 'block').map(m => m.x + ',' + m.y));
// 照明：点灯／ちらつき／消灯。バックヤードの「点灯」は、消灯とちらつきを半分ずつにする（段階3、答え14）
const lightsAll = map.marks.filter(m => m.kind === 'light' || m.kind === 'flicker' || m.kind === 'dark')
  .map(m => ({ x: m.x, y: m.y, mode: m.kind === 'light' ? 'on' : m.kind }));
{ let n = 0; for (const l of lightsAll) if (l.mode === 'on' && map.tiles[l.y][l.x] === 'B') l.mode = (n++ % 2) ? 'flicker' : 'dark'; }
const lightsOn = lightsAll.filter(l => l.mode !== 'dark');   // 光るもの（点灯とちらつき）
const startMark = map.marks.find(m => m.kind === 'start');

const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= D) ? '.' : tiles[y][x];
// ---------- 出入口：右（東出入口。最初から）／左（西出入口。鍵を取った次の回から）／搬入口（バックヤードのシャッター） ----------
// 出入口のマス（D と L）は扉。会計して、その回の出口になった扉だけが開く（openCells に入る）
const LS_LEFT = 'yamiyo.leftUnlocked';
// 西出入口の鍵を拾ったことがあるか（ブラウザに記録）。拾った瞬間に記録するので、毎回読みなおす
const leftUnlocked = () => { try { return localStorage.getItem(LS_LEFT) === '1'; } catch (e) { return false; } };
const saveLeftUnlocked = () => { try { localStorage.setItem(LS_LEFT, '1'); } catch (e) {} };
// 薬局の鍵を拾ったことがあるか（ブラウザに記録。拾った次の回から、薬局のテープは最初から外れている）
const LS_PHARM = 'yamiyo.pharmUnlocked';
const pharmUnlocked = () => { try { return localStorage.getItem(LS_PHARM) === '1'; } catch (e) { return false; } };
const savePharmUnlocked = () => { try { localStorage.setItem(LS_PHARM, '1'); } catch (e) {} };
const EXITS = {}; // right / left / dock → { cells:[[x,y]...], kind:'auto'|'shutter', cx, cz, inX, inZ（内側の向き） }
{
  const groups = [];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const t = tiles[y][x]; if (t !== 'D' && t !== 'L') continue;
    const g = groups.find(g => g.t === t && g.cells.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) === 1));
    if (g) g.cells.push([x, y]); else groups.push({ t, cells: [[x, y]] });
  }
  const doors = groups.filter(g => g.t === 'D').sort((a, b) => a.cells[0][0] - b.cells[0][0]);
  const dock = groups.find(g => g.t === 'L');
  const set = (name, g, kind) => {
    if (!g) return;
    const cx = g.cells.reduce((s, c) => s + c[0] + .5, 0) / g.cells.length, cz = g.cells.reduce((s, c) => s + c[1] + .5, 0) / g.cells.length;
    const [x0, y0] = g.cells[0];
    // 内側＝床がある方。外側は「なし（外）」
    const inner = [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([dx, dy]) => { const t = (x0 + dx < 0 || y0 + dy < 0 || x0 + dx >= W || y0 + dy >= D) ? '.' : tiles[y0 + dy][x0 + dx]; return t !== '.' && t !== '#'; }) || [0, -1];
    EXITS[name] = { name, cells: g.cells, kind, cx, cz, inX: inner[0], inZ: inner[1], alongX: g.cells.length < 2 || g.cells[0][1] === g.cells[1][1] };
  };
  if (doors.length > 1) set('left', doors[0], 'auto');
  set('right', doors[doors.length - 1], 'auto');
  set('dock', dock, 'shutter');
  // 左の出入口の「最初から閉鎖」は地図の目印ではなく、ここで扱う（解放済みでその回に使うときだけ外す）
  if (EXITS.left) EXITS.left.cells.forEach(([x, y]) => blocked.delete(x + ',' + y));
}
const openCells = new Set();
// ---------- 鍵のかかる扉（段階2）：遊び始めるたびに全部閉まり、対応する鍵を持っていると開けられる ----------
// backyard：売り場とバックヤードをつなぐ左下の扉 / counter：サービスカウンターの入口 / office：事務所の入口
// cells：鍵を開ける扉（その前で開ける）。extra：いっしょに開く扉
// バックヤードの鍵は、ベーカリーの裏の扉（2列18行）で開ける。開けると、売り場の上の「立入禁止の扉」（K）もぜんぶ通れるようになる
// pharmacy：薬局の通路の両はしの規制テープ（薬局の鍵で外す。外れたテープは通れる）
const LOCKS = { backyard: { name: 'バックヤード', cells: [[2, 18]], extra: [] }, counter: { name: 'サービスカウンター', cells: [[46, 31]] }, office: { name: '事務所', cells: [[79, 4]] },
  pharmacy: { name: '薬局', cells: [[21, 13], [22, 13], [25, 13], [26, 13], [21, 24], [22, 24], [25, 24], [26, 24]], tape: true } };
for (const l of Object.values(LOCKS)) l.cells = l.cells.filter(([x, y]) => tileAt(x, y) === (l.tape ? 'N' : 'P'));   // 地図が変わって扉がなくなっていたら外す
const TAPE = new Set(LOCKS.pharmacy.cells.map(([x, y]) => x + ',' + y));
// 置き物で通れないマス（バックヤード：パンのキッチンの機械、壁ぞいに積んだ段ボール。見た目は js/backstage.js）
// kitchen：ベーカリーの裏（左の縦の通路）。oven＝オーブン、table＝作業台、rack＝パンの台車、flour＝粉袋
const DECO = { oven: [[1, 6], [1, 7], [1, 11], [1, 12]], table: [[3, 8], [3, 9]], rack: [[3, 14], [3, 15]], flour: [[1, 15]],
  boxes: [[9, 1], [10, 1], [22, 1], [23, 1], [31, 1], [38, 1], [39, 1], [47, 1], [53, 1], [54, 1], [60, 2], [66, 1], [67, 1], [70, 3], [77, 7], [78, 7]] };   // 47〜67列は店を広げた分（PR #46）の上の通路。60列だけ反対側の壁ぞい
const deco = new Set(Object.values(DECO).flat().filter(([x, y]) => tiles[y] && tiles[y][x] === 'B').map(([x, y]) => x + ',' + y));
const rubble = new Set();   // 崩れた段ボールでふさがったマス（バックヤード。しばらくすると片づく）
const lockedCells = new Set();
const tempLocked = new Set();   // のしのしさまに追われている間だけ閉まる扉（js/nosi.js）。途中セーブには入れない
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (tileAt(x, y) === 'K') LOCKS.backyard.extra.push([x, y]);
const lockCells = l => [...l.cells, ...(l.extra || [])];
function relockAll() { lockedCells.clear(); for (const l of Object.values(LOCKS)) for (const [x, y] of lockCells(l)) lockedCells.add(x + ',' + y); }
function unlock(name) { for (const [x, y] of lockCells(LOCKS[name])) lockedCells.delete(x + ',' + y); }
relockAll();
// 領域（段階3）：1＝店内、2＝バックヤード、3＝境界の扉（プレイヤーは通れる、怪異は通れない）
const STORE = 1, BACK = 2, BORDER = 3;
const region = new Uint8Array(W * D);
{
  const back = (x, y) => { const t = tileAt(x, y); return t === 'B' || t === 'L'; };
  const nb = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const t = tileAt(x, y);
    if (back(x, y)) region[x + y * W] = BACK;
    else if (t === 'P' || t === 'K') {
      const open = nb(x, y).filter(([a, b]) => { const u = tileAt(a, b); return u !== '#' && u !== '.' && u !== 'P' && u !== 'K'; });
      const nB = open.filter(([a, b]) => back(a, b)).length;
      region[x + y * W] = nB === 0 ? STORE : nB === open.length ? BACK : BORDER;
    } else if (t !== '#' && t !== '.') region[x + y * W] = STORE;
  }
}
const regionAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= D) ? 0 : region[x + y * W];
// 売り場のマスと、壁なしでとなり合うバックヤードの床（B・冷蔵庫 C・搬入口 L）の境目。ここには薄い壁を立てる（中がむき出しにならないように）
const BACKISH = 'BCL';
const seam = (x, y, dx, dy) => { const t = tileAt(x, y), u = tileAt(x + dx, y + dy); return SHELF.includes(t) && BACKISH.includes(u); };
// 裏がバックヤードの床（B）の棚：裏をガラス窓にして、売り場から見えるキッチン（加工場）にする。棚は低い対面ケース（2026-12-19、まろ）
const kitchenBack = (x, y) => [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([dx, dy]) => seam(x, y, dx, dy) && tileAt(x + dx, y + dy) === 'B');
const seams = []; for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (seam(x, y, dx, dy)) seams.push([x, y, dx, dy, tileAt(x + dx, y + dy) === 'B']);
// 窓の向こうのキッチンの作業台のマスは通れない（作業台・シンクを置く）
for (const [x, y, dx, dy, win] of seams) if (win) deco.add((x + dx) + ',' + (y + dy));
const isSolid = (x, y) => { const t = tileAt(x, y), k = x + ',' + y; if (lockedCells.has(k) || tempLocked.has(k) || rubble.has(k) || deco.has(k)) return true; if (TAPE.has(k)) return false;   // 外した薬局のテープは通れる
  if (t === 'K') return false;   // 立入禁止の扉は、バックヤードの鍵を開けたら通れる
  if (t === 'D' || t === 'L') return !openCells.has(k); return SOLID.has(t) || blocked.has(k); };
// 場所ごとの高さ（地図の heights）。塗っていないマスは種類ごとの標準の高さ
const HT = {}; (map.heights || []).forEach(h => { HT[h.x + ',' + h.y] = h.level; });
const LEVEL_H = { low: 0.95, high: 2.3, ceil: H };
const heightOf = (x, y, def) => LEVEL_H[HT[x + ',' + y]] ?? def;
const DEFAULT_H = { '#': H, R: 1.0, '1': 0.8, '2': 1.0, '3': 1.1, '4': 1.0, '5': 1.2, '6': 1.0, '7': 1.0, '8': 1.0, '9': 1.0, r: 1.0, S: 0.9, Y: 0.95, Z: 1.1, q: 1.1, H: H, K: 2.2, X: 1.0, N: 0, '.': H };
// ---------- 薄い棚：並びの向きを隣のマスから自動で決める ----------
const SHELF_DEPTH = 0.5;
const isShelfAt = (x, y) => SHELF.includes(tileAt(x, y)) && !blocked.has(x + ',' + y);
const SB = {}; // "x,y" → { cx, cz, sx, sz } 棚の箱（床から見た範囲）
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  if (!isShelfAt(x, y)) continue;
  const run = (dx, dy) => { let n = 1; for (let i = 1; isShelfAt(x + dx * i, y + dy * i); i++) n++; for (let i = 1; isShelfAt(x - dx * i, y - dy * i); i++) n++; return n; };
  const rx = run(1, 0), rz = run(0, 1);
  let box = { cx: x + .5, cz: y + .5, sx: 0.98, sz: 0.98 };
  // 角（縦横どちらにも3つ以上続く）や、向きが決まらない棚は正方形のまま
  if (rx !== rz && Math.min(rx, rz) < 3) {
    const alongX = rx > rz; // true: 横に並ぶ棚（奥行きは z 方向）
    // 厚みの方向の両隣：棚なら背中合わせ、壁など通れないものなら壁際に寄せる
    const side = s => alongX ? [x, y + s] : [x + s, y];
    const pull = s => { const [a, b] = side(s); return isShelfAt(a, b) ? 2 : ((isSolid(a, b) || seam(x, y, a - x, b - y)) && !isSolid(...side(-s))) ? 1 : 0; };
    const pm = pull(-1), pp = pull(1);
    const dir = pm > pp ? -1 : pp > pm ? 1 : 0;
    const off = dir * (0.5 - SHELF_DEPTH / 2);
    box = alongX ? { cx: x + .5, cz: y + .5 + off, sx: 1.0, sz: SHELF_DEPTH } : { cx: x + .5 + off, cz: y + .5, sx: SHELF_DEPTH, sz: 1.0 };
  }
  SB[x + ',' + y] = box;
}
// L字の角の棚（横の列と縦の列がつながる所）：角のマスは、横の列の奥行きと縦の列の奥行きが重なる小さい四角にする（はみ出さないように。2026-12-19、まろ「本棚の角がおかしい」）
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  const b = SB[x + ',' + y]; if (!b || !isShelfAt(x, y) || b.sx < 0.95 || b.sz < 0.95) continue;
  const h = [SB[(x - 1) + ',' + y], SB[(x + 1) + ',' + y]].find(n => n && isShelfAt(x, y) && n.sz < 0.9 && n.sx > 0.95);
  const v = [SB[x + ',' + (y - 1)], SB[x + ',' + (y + 1)]].find(n => n && n.sx < 0.9 && n.sz > 0.95);
  if (h && v) SB[x + ',' + y] = { cx: v.cx, cz: h.cz, sx: v.sx, sz: h.sz };
}
// 冷蔵・生鮮（畜産 d・水産 j・農産/青果 h・乳製品 l・飲料 b・お酒 g・卵 k・お惣菜 e）と、冷凍食品 c・パン i
// 冷凍：壁や棚に背中が付いていればガラス扉の縦型ケース、島なら上が開いた平置きの冷凍庫。パン：壁ぞいは斜めの段の棚、島は木の台に段の棚
// 壁や棚に背中が付いていれば冷蔵の多段ケース（お惣菜はショーケース、卵は台車）、島なら平台・カゴの台・瓶の棚
const FRESH = {}; // "x,y" → { kind: 'case'|'deli'|'egg'|'flat'|'basket'|'bottle', front:[fx,fz] }
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  const t = tileAt(x, y), key = x + ',' + y, b = SB[key];
  // 地図の高さで「低い」にしたマスは、種類にかかわらず平積み（2026-12-19、まろ）：冷蔵・パンは平台、冷凍は平置き、乾いた商品は台に箱を積む
  const kb = b && isShelfAt(x, y) && kitchenBack(x, y);
  if (kb) {   // 窓の手前の低い対面ケース（窓に背中を付ける）
    const [bx, bz] = kb, dep = 0.85, o = 0.5 - dep / 2;
    SB[key] = bx ? { cx: x + .5 + bx * o, cz: y + .5, sx: dep, sz: 1.0 } : { cx: x + .5, cz: y + .5 + bz * o, sx: 1.0, sz: dep };
    FRESH[key] = { kind: t === 'c' ? 'chest' : 'flat', alongX: !bx, front: bx ? [-bx, 0] : [0, -bz], low: true };
    continue;
  }
  if (b && isShelfAt(x, y) && HT[key] === 'low') {
    const run = (dx, dy) => { let n = 1; for (let i = 1; isShelfAt(x + dx * i, y + dy * i); i++) n++; for (let i = 1; isShelfAt(x - dx * i, y - dy * i); i++) n++; return n; };
    const alongX = run(1, 0) >= run(0, 1);
    SB[key] = { cx: x + .5, cz: y + .5, sx: alongX ? 1.0 : 0.9, sz: alongX ? 0.9 : 1.0 };
    FRESH[key] = { kind: t === 'c' ? 'chest' : t === 'h' ? 'basket' : 'djlbkei'.includes(t) ? 'flat' : 'pile', alongX, front: alongX ? [0, 1] : [1, 0] };   // 野菜・果物はカゴの平積み（まろ）
    continue;
  }
  if (!'djhlbgkeci'.includes(t) || !b || !isShelfAt(x, y)) continue;
  const offX = b.cx - (x + .5), offZ = b.cz - (y + .5);
  // 畜産・水産・冷凍は、壁に背中が付いているときだけ多段ケース／ガラス扉。島（棚どうしで背中合わせ）は平台・平置き（2026-12-19、まろ）
  const flatIsle = 'djc'.includes(t) && tileAt(x + Math.sign(offX), y + Math.sign(offZ)) !== '#' && !seam(x, y, Math.sign(offX), Math.sign(offZ));
  if ((Math.abs(offX) > 0.01 || Math.abs(offZ) > 0.01) && !flatIsle) {         // 背中付き → 多段ケース（奥行き0.8m）
    const bx = Math.sign(offX), bz = Math.sign(offZ), dep = 0.8, o = 0.5 - dep / 2;
    SB[key] = bx ? { cx: x + .5 + bx * o, cz: y + .5, sx: dep, sz: 1.0 } : { cx: x + .5, cz: y + .5 + bz * o, sx: 1.0, sz: dep };
    FRESH[key] = { kind: t === 'e' ? 'deli' : t === 'k' ? 'egg' : t === 'c' ? 'freezer' : t === 'i' ? 'breadwall' : 'case', front: [-bx, -bz] };
  } else {
    const alongX = b.sx >= b.sz;
    SB[key] = { cx: x + .5, cz: y + .5, sx: alongX ? 1.0 : 0.9, sz: alongX ? 0.9 : 1.0 };
    FRESH[key] = { kind: t === 'h' ? 'basket' : 'gb'.includes(t) ? 'bottle' : t === 'k' ? 'egg' : t === 'c' ? 'chest' : t === 'i' ? 'bread' : 'flat', alongX, front: alongX ? [0, 1] : [1, 0] };
  }
}
const inBox = (b, px, pz, pad = 0) => Math.abs(px - b.cx) < b.sx / 2 + pad && Math.abs(pz - b.cz) < b.sz / 2 + pad;
// 視線をさえぎる高さ（目の高さ1.6m付近より低いものは、向こうが見える）
// サッカー台：壁ぞいの奥行き0.6mの台。背中は隣の壁（なければ通れない側）に付ける
const SACK_DEPTH = 0.6;
function sackerBack(x, y) {
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  return dirs.find(([dx, dy]) => tileAt(x + dx, y + dy) === '#') || dirs.find(([dx, dy]) => SOLID.has(tileAt(x + dx, y + dy)) && tileAt(x + dx, y + dy) !== 'Y') || [0, 1];
}
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  if (tileAt(x, y) !== 'Y' || blocked.has(x + ',' + y)) continue;
  const [dx, dy] = sackerBack(x, y), off = (1 - SACK_DEPTH) / 2;
  SB[x + ',' + y] = { cx: x + .5 + dx * off, cz: y + .5 + dy * off, sx: dx ? SACK_DEPTH : 1, sz: dy ? SACK_DEPTH : 1 };
}
function sightHeight(x, y) {
  if (!isSolid(x, y)) return 0;
  const t = tileAt(x, y);
  if (blocked.has(x + ',' + y) && (t === 'P' || t === 'D')) return 2.3;
  const fk = FRESH[x + ',' + y];
  if (fk && (fk.kind === 'flat' || fk.kind === 'basket' || fk.kind === 'deli' || fk.kind === 'chest' || fk.kind === 'pile')) return heightOf(x, y, 1.0);   // 平台やカゴの台は低いので向こうが見える
  if (SHELF.includes(t)) return heightOf(x, y, 1.75);
  if (t === '.' || t === 'H' || t === 'K' || t === 'X' || t === 'N') return DEFAULT_H[t];
  if (t === 'D' || t === 'L') return H;
  return heightOf(x, y, DEFAULT_H[t] ?? H);
}

// ---------- 立ち位置 ----------
function findSpot() {
  if (startMark) return { x: startMark.x + .5, z: startMark.y + .5, yaw: 0 };
  for (let y = D - 2; y > 0; y--) for (let x = 0; x < W; x++) if (tileAt(x, y + 1) === 'D' && !blocked.has(x + ',' + (y + 1)) && !isSolid(x, y)) return { x: x + .5, z: y + .5, yaw: 0 };
  return { x: 2.5, z: 2.5, yaw: 0 };
}
// 出入口から入ったときの立ち位置：扉のすぐ内側で、店の中を向く
function entranceSpot(name) {
  const e = EXITS[name]; if (!e) return findSpot();
  return { x: e.cx + e.inX, z: e.cz + e.inZ, yaw: Math.atan2(-e.inX, -e.inZ) };
}

// ---------- 当たり判定（体の円と、棚などの箱） ----------
// 薄い壁（マスの境目に立つ板。js/amida.js の異界のあみだくじ）：{ cx, cz, sx, sz } の箱。プレイヤーだけが当たる（のしのしさまは乗りこえる）
const thinWalls = [];
function blockedAt(nx, nz) {
  for (const b of thinWalls) {
    const qx = Math.max(b.cx - b.sx / 2, Math.min(nx, b.cx + b.sx / 2)), qz = Math.max(b.cz - b.sz / 2, Math.min(nz, b.cz + b.sz / 2));
    if ((nx - qx) ** 2 + (nz - qz) ** 2 < RAD * RAD) return true;
  }
  for (let cy = Math.floor(nz - RAD); cy <= Math.floor(nz + RAD); cy++)
    for (let cx = Math.floor(nx - RAD); cx <= Math.floor(nx + RAD); cx++) {
      if (!isSolid(cx, cy)) continue;
      const b = SB[cx + ',' + cy];
      if (!b) return true;
      // 棚は箱の範囲だけ当たる（円と箱の重なり）
      const qx = Math.max(b.cx - b.sx / 2, Math.min(nx, b.cx + b.sx / 2)), qz = Math.max(b.cz - b.sz / 2, Math.min(nz, b.cz + b.sz / 2));
      if ((nx - qx) ** 2 + (nz - qz) ** 2 < RAD * RAD) return true;
    }
  return false;
}

// 事務所の部屋（扉の右の3列、1〜7行）。扉の場所から決める（2026-12-19、店を大きくしたときに右へ26列ずれた）
const OFFICE = (() => { const d = LOCKS.office.cells[0] || [79, 4]; return { x0: d[0] + 1, x1: d[0] + 3, y0: 1, y1: 7 }; })();
// サービスカウンターの中（扉の右の4列×4行）
// サービスカウンターの中：扉の両どなりの床からたどって、せまいほう（売り場ではないほう）の床。扉の向きはどちらでもよい
const COUNTER_IN = (() => {
  const d = LOCKS.counter.cells[0] || [46, 31];
  const fill = (sx, sy) => { const seen = new Set(), q = [[sx, sy]];
    while (q.length && seen.size < 60) { const [x, y] = q.pop(), k = x + ',' + y; if (seen.has(k) || tileAt(x, y) !== '_') continue; seen.add(k);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) q.push([x + dx, y + dy]); }
    return seen; };
  let best = null;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const s = fill(d[0] + dx, d[1] + dy); if (s.size && s.size < 60 && (!best || s.size < best.size)) best = s; }
  const cells = best ? [...best].map(k => k.split(',').map(Number)) : [[d[0] + 1, d[1]]];
  const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), cells };
})();
export { seams, OFFICE, COUNTER_IN, H, EYE, RAD, SHELF, SOLID, SHELF_COL, FLOOR_COL, $, rnd, map, W, D, tiles, blocked, lightsAll, lightsOn, startMark, STORE, BACK, BORDER, regionAt, tileAt,
  LS_LEFT, leftUnlocked, saveLeftUnlocked, LS_PHARM, pharmUnlocked, savePharmUnlocked, TAPE, rubble, DECO, deco, EXITS, openCells, LOCKS, lockedCells, tempLocked, relockAll, unlock, isSolid, heightOf, DEFAULT_H, isShelfAt, SB, FRESH, inBox, sackerBack, sightHeight,
  findSpot, entranceSpot, blockedAt, thinWalls };
