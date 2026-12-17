import * as THREE from '../vendor/three.module.js';
import { PALETTE, MONSTER } from './sprites.js';

const H = 3.0, EYE = 1.6, RAD = 0.28;
const SHELF = 'abcdefghijklmno';
const SOLID = new Set(['.', '#', 'R', 'X', 'N', 'H', 'K', '1', '2', '3', '4', 'q', 'r', 'S', 'Y', ...SHELF]);
const SHELF_COL = {a:0xd9622b,b:0x3aa6a0,c:0x7fb3e6,d:0xc4435a,e:0xb58a3a,f:0x8e7fd1,g:0x8a4b2a,h:0x5aa63a,i:0xd9a35c,j:0x4f8fd9,k:0xe8dcae,l:0xa9c8e8,m:0xa8483a,n:0x3fae7a,o:0xc9569a};
const FLOOR_COL = {_:'#b9bec9', B:'#4a3d5e', T:'#33527f', C:'#2c7487', P:'#6b4a2a', D:'#3d4048', L:'#3a3d44', '3':'#323946'};
const $ = id => document.getElementById(id);
// 場所から決まる疑似乱数（毎回同じ見た目になる）
function rnd(a, b) { let h = (Math.imul(a + 7, 374761393) + Math.imul(b + 13, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const map = await (await fetch('data/map.json')).json();
const W = map.w, D = map.h, tiles = map.tiles;
const blocked = new Set(map.marks.filter(m => m.kind === 'block').map(m => m.x + ',' + m.y));
const lightsOn = map.marks.filter(m => m.kind === 'light');
const startMark = map.marks.find(m => m.kind === 'start');

const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= D) ? '.' : tiles[y][x];
// ---------- 出入口：右（最初から）／左（旧出入口。鍵を取った次の回から）／搬入口（バックヤードのシャッター） ----------
// 出入口のマス（D と L）は扉。会計して、その回の出口になった扉だけが開く（openCells に入る）
const LS_LEFT = 'yamiyo.leftUnlocked';
const leftUnlocked = (() => { try { return localStorage.getItem(LS_LEFT) === '1'; } catch (e) { return false; } })();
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
const isSolid = (x, y) => { const t = tileAt(x, y), k = x + ',' + y; if (t === 'D' || t === 'L') return !openCells.has(k); return SOLID.has(t) || blocked.has(k); };
// 場所ごとの高さ（地図の heights）。塗っていないマスは種類ごとの標準の高さ
const HT = {}; (map.heights || []).forEach(h => { HT[h.x + ',' + h.y] = h.level; });
const LEVEL_H = { low: 0.95, high: 2.3, ceil: H };
const heightOf = (x, y, def) => LEVEL_H[HT[x + ',' + y]] ?? def;
const DEFAULT_H = { '#': H, R: 1.0, '1': 0.8, '2': 1.0, '3': 2.2, '4': 1.0, r: 1.0, S: 0.9, Y: 0.95, q: 1.1, H: H, K: 2.2, X: 1.0, N: 0, '.': H };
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
    const pull = s => { const [a, b] = side(s); return isShelfAt(a, b) ? 2 : (isSolid(a, b) && !isSolid(...side(-s))) ? 1 : 0; };
    const pm = pull(-1), pp = pull(1);
    const dir = pm > pp ? -1 : pp > pm ? 1 : 0;
    const off = dir * (0.5 - SHELF_DEPTH / 2);
    box = alongX ? { cx: x + .5, cz: y + .5 + off, sx: 1.0, sz: SHELF_DEPTH } : { cx: x + .5 + off, cz: y + .5, sx: SHELF_DEPTH, sz: 1.0 };
  }
  SB[x + ',' + y] = box;
}
// 冷蔵・生鮮（畜産 d・水産 j・農産/青果 h・乳製品 l・飲料 b・お酒 g・卵 k・お惣菜 e）
// 壁や棚に背中が付いていれば冷蔵の多段ケース（お惣菜はショーケース、卵は台車）、島なら平台・カゴの台・瓶の棚
const FRESH = {}; // "x,y" → { kind: 'case'|'deli'|'egg'|'flat'|'basket'|'bottle', front:[fx,fz] }
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  const t = tileAt(x, y), key = x + ',' + y, b = SB[key];
  if (!'djhlbgke'.includes(t) || !b || !isShelfAt(x, y)) continue;
  const offX = b.cx - (x + .5), offZ = b.cz - (y + .5);
  if (Math.abs(offX) > 0.01 || Math.abs(offZ) > 0.01) {         // 背中付き → 多段ケース（奥行き0.8m）
    const bx = Math.sign(offX), bz = Math.sign(offZ), dep = 0.8, o = 0.5 - dep / 2;
    SB[key] = bx ? { cx: x + .5 + bx * o, cz: y + .5, sx: dep, sz: 1.0 } : { cx: x + .5, cz: y + .5 + bz * o, sx: 1.0, sz: dep };
    FRESH[key] = { kind: t === 'e' ? 'deli' : t === 'k' ? 'egg' : 'case', front: [-bx, -bz] };
  } else {
    const alongX = b.sx >= b.sz;
    SB[key] = { cx: x + .5, cz: y + .5, sx: alongX ? 1.0 : 0.9, sz: alongX ? 0.9 : 1.0 };
    FRESH[key] = { kind: t === 'h' ? 'basket' : 'gb'.includes(t) ? 'bottle' : t === 'k' ? 'egg' : 'flat', alongX, front: alongX ? [0, 1] : [1, 0] };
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
  if (fk && (fk.kind === 'flat' || fk.kind === 'basket' || fk.kind === 'deli')) return heightOf(x, y, 1.0);   // 平台やカゴの台は低いので向こうが見える
  if (SHELF.includes(t)) return heightOf(x, y, 1.75);
  if (t === '.' || t === 'H' || t === 'K' || t === 'X' || t === 'N') return DEFAULT_H[t];
  if (t === 'D' || t === 'L') return H;
  return heightOf(x, y, DEFAULT_H[t] ?? H);
}

// ---------- renderer / scene ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050508);
scene.fog = new THREE.FogExp2(0x050508, 0.055);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
camera.rotation.order = 'YXZ';
scene.add(camera);
scene.add(new THREE.AmbientLight(0x6670a0, 0.55));

// ---------- floor (pixel texture) ----------
{
  const S = 16, c = document.createElement('canvas');
  c.width = W * S; c.height = D * S;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const t = tiles[y][x];
    if (t === '.') continue;
    if (t === '_') {
      // 白っぽいタイル：1マスを2×2枚のタイルにして、目地を入れる
      g.fillStyle = '#7d8391'; g.fillRect(x * S, y * S, S, S);
      for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
        const v = 182 + Math.floor(rnd(x * 2 + tx, y * 2 + ty) * 22);
        g.fillStyle = `rgb(${v},${v + 3},${v + 10})`;
        g.fillRect(x * S + tx * 8 + 1, y * S + ty * 8 + 1, 7, 7);
      }
      continue;
    }
    g.fillStyle = FLOOR_COL[t] || FLOOR_COL._;
    g.fillRect(x * S, y * S, S, S);
    g.strokeStyle = '#0003'; g.strokeRect(x * S + .5, y * S + .5, S - 1, S - 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: tex }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, D / 2);
  scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ color: 0x1b1d24 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(W / 2, H, D / 2);
  scene.add(ceil);
}

// ---------- blocks ----------
function stripeMat() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'); g.fillStyle = '#d4a017'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#151515';
  for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 16, 32); g.lineTo(i * 16 + 8, 32); g.lineTo(i * 16 + 40, 0); g.lineTo(i * 16 + 32, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshLambertMaterial({ map: t });
}
const boxes = []; // {x,y,h,w,d,color,yoff}
const wallCells = [], shelfCells = [], bakeryCells = [], regCells = [], deskCells = [], sackerCells = [], swingCells = [], slideCells = [];
const stripe = stripeMat(), stripedMeshes = [];
const unit = new THREE.BoxGeometry(1, 1, 1);
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  const t = tiles[y][x], blk = blocked.has(x + ',' + y);
  const add = (h, color, o = {}) => boxes.push({ x, y, h, color, w: o.w || 0.98, d: o.d || 0.98, yo: o.yo || 0 });
  if (t === '#') wallCells.push([x, y]);
  else if (SHELF.includes(t)) shelfCells.push([x, y, t]);
  else if (t === 'q') bakeryCells.push([x, y]);
  else if (t === 'R' || t === '4' || t === 'r') regCells.push([x, y, t]);
  else if (t === 'S') deskCells.push([x, y]);
  else if (t === 'Y') sackerCells.push([x, y]);
  else if (t === 'H') add(H, 0x7e8798, { w: 1, d: 1 });
  else if (t === 'K') { swingCells.push([x, y, true]); add(0.7, 0x6b6f78, { yo: 2.3, w: 1, d: 1 }); }
  else if (t === '1') add(heightOf(x, y, 0.8), 0x5a3d8a);
  else if (t === '2') add(heightOf(x, y, 1.0), 0x3d5a8a);
  else if (t === '3') add(heightOf(x, y, 2.2), 0x8a3d6a);
  else if (t === 'X') { const m = new THREE.Mesh(unit, stripe); m.scale.set(0.98, 1.0, 0.5); m.position.set(x + .5, .5, y + .5); scene.add(m); }
  else if (t === 'N') { const m = new THREE.Mesh(unit, stripe); m.scale.set(1, 0.25, 0.1); m.position.set(x + .5, 1.0, y + .5); scene.add(m); }
  else if (t === 'P' || t === 'D') {
    // 従業員用の出入口（トイレ以外の通れるドア）はスイングドア
    const toilet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(x + dx, y + dy) === 'T');
    if (t === 'P' && toilet) slideCells.push([x, y, blk]);          // トイレは引き戸
    else if (t === 'P' && !blk) swingCells.push([x, y, false]);
    add(0.7, t === 'P' ? 0x6b4a2a : 0x4d525c, { yo: 2.3, w: 1, d: 1 });
  }
  else if (t === 'L') add(0.7, 0x4d525c, { yo: 2.3, w: 1, d: 1 });
  if (blk && (t === 'D' || (t === 'P' && !slideCells.some(q => q[0] === x && q[1] === y)))) add(2.3, 0x8b2e2e, { w: 0.9, d: 0.2 });
}
{
  const mesh = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), boxes.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  boxes.forEach((b, i) => {
    m.compose(new THREE.Vector3(b.x + .5, b.yo + b.h / 2, b.y + .5), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, col.set(b.color));
  });
  scene.add(mesh);
}

// ---------- walls: 白い壁に下だけ色の帯 + レジ側の貼り紙 ----------
{
  const c = document.createElement('canvas'); c.width = 16; c.height = 48; const g = c.getContext('2d');
  g.fillStyle = '#c9ccd3'; g.fillRect(0, 0, 16, 48);
  for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(110,115,130,0.07)'; g.fillRect(Math.floor(rnd(i, 1) * 16), Math.floor(rnd(i, 2) * 30), 1, 1 + Math.floor(rnd(i, 3) * 3)); }
  g.fillStyle = '#2c4c52'; g.fillRect(0, 31, 16, 1);
  g.fillStyle = '#3f6b73'; g.fillRect(0, 32, 16, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  const mesh = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial({ map: t }), wallCells.length), m = new THREE.Matrix4();
  wallCells.forEach(([x, y], i) => { const h = heightOf(x, y, H); m.compose(new THREE.Vector3(x + .5, h / 2, y + .5), new THREE.Quaternion(), new THREE.Vector3(1, h, 1)); mesh.setMatrixAt(i, m); });
  scene.add(mesh);
  // 貼り紙（レジ側＝南寄りの壁に、場所から決まる位置で）
  const posters = [
    ['特売', '#c8302c', '#fff', '本日限り'], ['深夜営業', '#1d3f78', '#fff', '24時間'], ['防犯カメラ', '#e8e4d0', '#222', '作動中'],
    ['お静かに', '#e8e4d0', '#222', ''], ['迷子の', '#f1d84a', '#222', 'お知らせ'], ['レジ混雑', '#e8e4d0', '#b22', 'します']];
  const ptex = posters.map(([a, bg, fg, b]) => {
    const pc = document.createElement('canvas'); pc.width = 44; pc.height = 60; const q = pc.getContext('2d');
    q.fillStyle = bg; q.fillRect(0, 0, 44, 60); q.fillStyle = fg; q.textAlign = 'center'; q.textBaseline = 'middle';
    q.font = 'bold 14px sans-serif'; q.fillText(a, 22, 24, 38);
    q.font = 'bold 9px sans-serif'; q.fillText(b, 22, 42, 38); q.strokeStyle = fg + '88'; q.strokeRect(2.5, 2.5, 39, 55);
    const tx = new THREE.CanvasTexture(pc); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = tx.minFilter = THREE.NearestFilter; tx.generateMipmaps = false;
    return new THREE.MeshLambertMaterial({ map: tx });
  });
  const pg = new THREE.PlaneGeometry(0.5, 0.68);
  const faces = [[0, -1, Math.PI], [0, 1, 0], [-1, 0, -Math.PI / 2], [1, 0, Math.PI / 2]];
  for (const [x, y] of wallCells) {
    if (y < 20) continue;
    faces.forEach(([dx, dy, rot], k) => {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= D || isSolid(nx, ny) || rnd(x * 4 + k, y) > 0.3) return;
      const pm = new THREE.Mesh(pg, ptex[Math.floor(rnd(y, x * 4 + k) * ptex.length)]);
      pm.position.set(x + .5 + dx * 0.51, 1.5 + (rnd(x, y + k) - 0.5) * 0.3, y + .5 + dy * 0.51);
      pm.rotation.set(0, rot, (rnd(x + k, y * 3) - 0.5) * 0.12); scene.add(pm);
    });
  }
}

// ---------- shelves: 金属の棚に商品が並ぶ ----------
{
  // 商品：高さのちがう箱や袋が並ぶ（色は売り場ごとにあとで掛ける）
  const pc = document.createElement('canvas'); pc.width = 32; pc.height = 12; const g = pc.getContext('2d');
  g.fillStyle = '#121216'; g.fillRect(0, 0, 32, 12);
  for (let i = 0, x = 0; x < 32; i++) {
    const w = 3 + Math.floor(rnd(i, 7) * 3), h = 6 + Math.floor(rnd(i, 9) * 6), v = 150 + Math.floor(rnd(i, 11) * 100);
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 12 - h, w - 1, h);
    g.fillStyle = `rgb(${Math.min(255, v + 60)},${Math.min(255, v + 60)},${Math.min(255, v + 60)})`; g.fillRect(x, 12 - h + Math.floor(h / 3), w - 1, 2);
    x += w;
  }
  const t = new THREE.CanvasTexture(pc); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  // 高さに合わせて段の数が変わる（0.4mごとに段板）
  const G = [], M = [], C = [];
  const COLORFUL = { a: [0xe8402a, 0xf2c230, 0x2f8fd9, 0xe86fa8, 0x7a3fb0, 0xf28a2a, 0x3fae5a, 0xf4f4f4], f: [0x3f9fe0, 0xf4f4f4, 0x8fd16b, 0xf2a0c0, 0x5a6fd1, 0xffd84a, 0x2ab0a0, 0xe86a3a], n: [0xf4f4f4, 0x3f7fd9, 0xe84a4a, 0x4fbf8a, 0xf2d24a, 0xb0b8c8, 0xf29ac0] };
  for (const [x, y, k] of shelfCells) {
    const bx = SB[x + ',' + y]; if (!bx || FRESH[x + ',' + y]) continue;
    const { cx, cz, sx, sz } = bx, base = new THREE.Color(SHELF_COL[k]);
    const h = heightOf(x, y, 1.75), nb = Math.max(2, Math.floor((h - 0.12) / 0.4) + 1), top = 0.12 + (nb - 1) * 0.4;
    M.push([cx, 0.05, cz, sx - 0.02, 0.1, sz - 0.02, 0x5d626d]);
    for (let b = 0; b < nb; b++) M.push([cx, 0.12 + b * 0.4, cz, sx, 0.05, sz, 0x9aa0ac]);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, c]) => M.push([cx + a * (sx / 2 - 0.03), (top + 0.03) / 2, cz + c * (sz / 2 - 0.03), 0.06, top + 0.03, 0.06, 0x6f7582]));
    if (COLORFUL[k]) {                                             // お菓子・日用品・医薬品：大きさのちがう色とりどりの商品
      const alongX = sx >= sz, len = alongX ? sx : sz, dep = alongX ? sz : sx, pal = COLORFUL[k];
      for (let lv = 0; lv < nb - 1; lv++) {
        let u = -len / 2 + 0.03;
        for (let i = 0; u < len / 2 - 0.08; i++) {
          const r1 = rnd(x * 31 + lv * 7 + i, y * 17 + i), r2 = rnd(x * 7 + i, y * 29 + lv), r3 = rnd(i * 3 + lv, x + y * 5);
          const w = Math.min(0.07 + r1 * 0.12, len / 2 - 0.03 - u), hgt = 0.1 + r2 * 0.24, d = dep * (0.55 + r3 * 0.35);
          const c = pal[Math.floor(rnd(x * 3 + i, y * 11 + lv * 13) * pal.length)];
          const py = 0.12 + lv * 0.4 + 0.025 + hgt / 2, mid = u + w / 2;
          C.push(alongX ? [cx + mid, py, cz, w - 0.01, hgt, d, c] : [cx, py, cz + mid, d, hgt, w - 0.01, c]);
          u += w;
        }
      }
      continue;
    }
    for (let lv = 0; lv < nb - 1; lv++) {
      const f = 0.72 + rnd(x * 5 + lv, y * 3) * 0.5;
      G.push([cx, 0.12 + lv * 0.4 + 0.025 + 0.17, cz, sx - 0.06, 0.34, sz - 0.06, base.clone().multiplyScalar(f * 1.1)]);
    }
  }
  const goods = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial({ map: t }), G.length);
  const metal = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), M.length);
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion();
  const put = (mesh, i, [px, py, pz, sx, sy, sz, c]) => { m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(sx, sy, sz)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, col.set(c)); };
  G.forEach((g, i) => put(goods, i, g)); M.forEach((g, i) => put(metal, i, g));
  scene.add(goods, metal);
  if (C.length) { const cm = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), C.length); C.forEach((g, i) => put(cm, i, g)); scene.add(cm); }
}

// ---------- 冷蔵・生鮮の売り場：多段ケース、平台、野菜のカゴ、お惣菜のショーケース、卵の台車、瓶の棚 ----------
{
  const B = [], L = [], V = [], GL = [];                         // B=箱(色つき) L=光る帯 V=多面体(野菜・卵) GL=ガラス
  const PACK = {
    d: [0xd97a86, 0xc95b6b, 0xe8a0a8, 0xb84a5a, 0xe3b9a0], j: [0xf0e8e0, 0xe86f5a, 0x6f8fc9, 0xd9d2c8, 0xf2a07a],
    h: [0x6fbf4a, 0x3f8f35, 0xe08a2a, 0xd23a2a, 0x8a4fa8, 0xf0d050], l: [0xf3d34a, 0x8a4fa8, 0x3f6fc9, 0xf4f4f4, 0x4fae5a, 0xe8823a, 0x7fc4e8],
    b: [0x3a7fd1, 0xe84a3a, 0xf2f2f2, 0x4fbf5a, 0xf2c230, 0xf28a2a, 0x2a2a2a], g: [0xe8c34a, 0x3a7fd1, 0xd23a3a, 0xc9c9c9, 0x4fae5a, 0xf0f0f0, 0x8a5a2a],
    e: [0xe8a23a, 0xc9572a, 0xf0d070, 0x6fae4a, 0xf4f4f4, 0xb03a2a, 0x8a4a2a], k: [0xd9a066, 0xc98a50, 0xf0ebe0],
  };
  const TRIM = { h: 0x2f7d3a, l: 0xe4e6ea, b: 0x2a5f9e, g: 0x1f5a4a };
  const VEG = [[0xa9d16b, 1.5, 1.2], [0x2f6b2a, 1.1, 1.0], [0xe07a2a, 0.5, 1.6], [0xd23a2a, 0.75, 0.7], [0xc9a06a, 0.8, 0.75], [0x8ec46b, 0.45, 2.2]];
  for (const [x, y, k] of shelfCells) {
    const f = FRESH[x + ',' + y]; if (!f) continue;
    const b = SB[x + ',' + y], pal = PACK[k];
    const pc = i => pal[Math.floor(rnd(x * 13 + i, y * 7 + i * 3) * pal.length)];
    // ローカル座標：u=横、v=背中からの距離、y=高さ（島は片側を「背中」とみなす）
    const [fx, fz] = f.front, depth = fx ? b.sx : b.sz;
    const backX = b.cx - fx * depth / 2, backZ = b.cz - fz * depth / 2;
    const put = (arr, u, v, py, su, sv, sy, c) => arr.push(fx ? [backX + fx * v, py, b.cz + u, sv, sy, su, c] : [b.cx + u, py, backZ + fz * v, su, sy, sv, c]);
    const putV = (u, v, py, c, sz, ratio, rr) => V.push(fx ? [backX + fx * v, py, b.cz + u, c, sz, ratio, rr] : [b.cx + u, py, backZ + fz * v, c, sz, ratio, rr]);
    if (f.kind === 'case') {
      const trim = TRIM[k] || 0x2a2d33, upright = 'bg'.includes(k);
      put(B, 0, 0.04, 1.0, 1.0, 0.08, 2.0, 0x1c1e23);              // 背板
      put(B, 0, 0.4, 0.27, 1.0, 0.8, 0.54, trim);                  // 下の台
      put(B, 0, 0.78, 0.6, 1.0, 0.04, 0.14, 0xd8dde3);             // 手前のふち
      put(B, 0, 0.22, 2.02, 1.0, 0.44, 0.08, trim);                // 上の屋根
      put(L, 0, 0.4, 1.97, 0.96, 0.05, 0.02, 0xf4fbff);            // 屋根の照明
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {    // 下の段
        const c = pc(i * 2 + j + 40);
        if (upright) { for (let n = 0; n < 2; n++) put(B, -0.38 + i * 0.32 + n * 0.12, 0.3 + j * 0.22, 0.62, 0.1, 0.1, 0.16, c); }
        else { put(B, -0.32 + i * 0.32, 0.3 + j * 0.24, 0.57, 0.28, 0.2, 0.02, 0xf2f2f2); put(B, -0.32 + i * 0.32, 0.3 + j * 0.24, 0.6, 0.24, 0.16, 0.04, c); }
      }
      for (let lv = 0; lv < 4; lv++) {                             // 上ほど奥行きが浅い棚
        const py = 0.86 + lv * 0.27, end = 0.66 - lv * 0.07;
        put(B, 0, (0.08 + end) / 2, py, 1.0, end - 0.08, 0.025, 0x8f959f);
        put(B, 0, end, py - 0.01, 1.0, 0.012, 0.05, 0xf2e6a0);     // 値札の帯
        put(L, 0, end - 0.06, py - 0.02, 0.94, 0.03, 0.01, 0xeaf6ff); // 棚の下の照明
        if (upright) {                                             // 缶やペットボトルを立てて並べる
          for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
            const v = end - 0.07 - j * 0.14; if (v < 0.12) continue;
            const tall = rnd(x * 3 + i, y + lv * 5) > 0.6, c = pc(lv * 11 + Math.floor(i / 2) + j);
            put(B, -0.42 + i * 0.12, v, py + 0.0125 + (tall ? 0.11 : 0.065), 0.08, 0.08, tall ? 0.22 : 0.13, c);
          }
        } else {
          for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
            const v = end - 0.12 - j * 0.2; if (v < 0.14) continue;
            const c = pc(lv * 9 + i * 2 + j), hh = k === 'l' ? 0.05 + rnd(i + lv, x + j) * 0.1 : 0.045;
            put(B, -0.32 + i * 0.32, v, py + 0.025, 0.28, 0.18, 0.02, k === 'l' ? c : 0xf2f2f2);  // トレー（乳製品は箱）
            put(B, -0.32 + i * 0.32, v, py + 0.035 + hh / 2, 0.24, 0.14, hh, c);
          }
        }
      }
    } else if (f.kind === 'deli') {
      // お惣菜のショーケース：木の腰板、2段の陳列、手前のガラス、上の照明
      put(B, 0, 0.42, 0.42, 1.0, 0.76, 0.84, 0x2a2d33);            // 本体
      put(B, 0, 0.79, 0.4, 1.0, 0.02, 0.8, 0x5a3b26);              // 木の腰板
      put(B, 0, 0.42, 0.86, 1.0, 0.76, 0.04, 0xc9ccd2);            // 下の段の台
      put(B, 0, 0.18, 1.08, 1.0, 0.3, 0.4, 0x2a2d33);              // 奥の高い段
      put(B, 0, 0.18, 1.29, 1.0, 0.3, 0.03, 0xc9ccd2);
      put(B, 0, 0.18, 1.62, 1.0, 0.04, 0.5, 0x3a2a1e);             // 奥の看板の板
      put(L, 0, 0.2, 1.62, 0.6, 0.045, 0.16, 0xf6e3b0);            // 看板（明るい）
      put(GL, 0, 0.76, 1.08, 1.0, 0.01, 0.42, 0);                  // 手前のガラス
      put(L, 0, 0.5, 1.48, 0.96, 0.04, 0.02, 0xfff1cf);            // 暖かい照明
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {    // 弁当・おかずのパック（黒い容器＋中身）
        const c = pc(i * 3 + j), u = -0.36 + i * 0.24;
        put(B, u, 0.45 + j * 0.2, 0.9, 0.2, 0.16, 0.03, 0x1b1b1b); put(B, u, 0.45 + j * 0.2, 0.93, 0.17, 0.13, 0.03, c);
      }
      for (let i = 0; i < 4; i++) { const c = pc(i + 20), u = -0.36 + i * 0.24;
        put(B, u, 0.18, 1.32, 0.2, 0.16, 0.03, 0x1b1b1b); put(B, u, 0.18, 1.35, 0.17, 0.13, 0.03, c); }
    } else if (f.kind === 'egg') {
      // 卵の台車：金属のかごに卵のパックを段々に積む
      const top = 1.6, dv = Math.min(depth, 0.75);
      for (const [u, v] of [[-0.44, 0.06], [0.44, 0.06], [-0.44, dv - 0.04], [0.44, dv - 0.04]]) put(B, u, v, top / 2, 0.03, 0.03, top, 0xa9aeb6);
      for (let lv = 0; lv < 5; lv++) {
        const py = 0.12 + lv * 0.32;
        put(B, 0, dv / 2, py, 0.92, dv - 0.06, 0.02, 0x9aa0ac);
        put(B, 0, dv - 0.03, py + 0.12, 0.9, 0.01, 0.015, 0xa9aeb6);  // 手前の柵
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const u = -0.29 + i * 0.29, v = 0.2 + j * (dv - 0.32), brown = rnd(x + lv, y + i) > 0.35;
          for (let st = 0; st < 2; st++) {                         // パックを2つ重ねる
            const yy = py + 0.04 + st * 0.07;
            put(B, u, v, yy, 0.27, 0.15, 0.012, 0xe8ecef);         // 透明パックの底
            for (let e = 0; e < 5; e++) for (let w = 0; w < 2; w++)
              putV(u - 0.1 + e * 0.05, v - 0.035 + w * 0.07, yy + 0.03, brown ? (e + w) % 3 ? 0xd9a066 : 0xc98a50 : 0xf0ebe0, 0.25, 1.3, 0);
          }
        }
      }
    } else if (f.kind === 'flat') {
      // 平台：腰の高さの冷蔵ケース。上からパックが見える（お惣菜は木の腰板）
      const lw = f.alongX ? 1.0 : 0.9, ld = f.alongX ? 0.9 : 1.0;
      B.push([b.cx, 0.38, b.cz, lw, 0.76, ld, k === 'e' ? 0x5a3b26 : 0x2a2d33]);
      B.push([b.cx, 0.79, b.cz, lw, 0.06, ld, 0x9aa0ac]);
      L.push([b.cx, 0.8, b.cz, lw * 0.9, 0.012, ld * 0.85, k === 'e' ? 0xfff1cf : 0xdfefff]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const px = b.cx + (-0.3 + i * 0.3) * (f.alongX ? 1 : 0.9), pz = b.cz + (-0.28 + j * 0.28) * (f.alongX ? 0.9 : 1);
        B.push([px, 0.84, pz, 0.26, 0.02, 0.22, k === 'e' ? 0x1b1b1b : 0xf2f2f2]); B.push([px, 0.87, pz, 0.22, 0.045, 0.18, pc(i * 3 + j)]);
      }
      for (const s of [-1, 1]) B.push(f.alongX ? [b.cx, 0.72, b.cz + s * 0.455, 1.0, 0.05, 0.012, 0xf2e6a0] : [b.cx + s * 0.455, 0.72, b.cz, 0.012, 0.05, 1.0, 0xf2e6a0]);
    } else if (f.kind === 'bottle') {
      // 瓶の棚（島）：両側から見える金属の棚に、酒瓶やペットボトルを並べる
      const dv = depth;
      for (const [u, v] of [[-0.47, 0.03], [0.47, 0.03], [-0.47, dv - 0.03], [0.47, dv - 0.03]]) put(B, u, v, 0.8, 0.05, 0.05, 1.6, 0x6f7582);
      put(B, 0, dv / 2, 0.8, 0.96, 0.03, 1.5, 0x5d626d);            // 真ん中の背板
      for (let lv = 0; lv < 4; lv++) {
        const py = 0.1 + lv * 0.4;
        put(B, 0, dv / 2, py, 1.0, dv, 0.04, 0x9aa0ac);
        if (lv === 3) continue;
        for (const side of [0, 1]) for (let i = 0; i < 6; i++) {
          const v = side ? dv * 0.75 : dv * 0.25, tall = rnd(x * 5 + i, y + lv + side) > 0.4;
          const c = k === 'g' ? [0x4a2a12, 0x1f4a2a, 0xd8e0e0, 0x6a3a1a, 0x2a2a2a][Math.floor(rnd(i + side, x * y + lv) * 5)] : pc(lv * 7 + i + side);
          put(B, -0.4 + i * 0.16, v, py + 0.02 + (tall ? 0.16 : 0.11), 0.08, 0.08, tall ? 0.32 : 0.22, c);
          if (tall) put(B, -0.4 + i * 0.16, v, py + 0.02 + 0.36, 0.03, 0.03, 0.08, c); // 瓶の首
        }
      }
    } else {
      // 野菜のカゴ：木の台にカゴを段々に置いて山盛り
      const low = 0.55, top = 0.95;
      B.push([b.cx, low / 2, b.cz, 0.98, low, 0.9, 0x6b4426]);
      B.push([b.cx, low + (top - low) / 2, b.cz, 0.42, top - low, 0.42, 0x7d5130]);
      const spots = [[-0.26, -0.22, low], [0.26, -0.22, low], [-0.26, 0.22, low], [0.26, 0.22, low], [0, 0, top]];
      spots.forEach(([ox, oz, by], si) => {
        B.push([b.cx + ox, by + 0.06, b.cz + oz, 0.4, 0.12, 0.36, 0xa77b45]);
        const vk = VEG[Math.floor(rnd(x * 5 + si, y * 9 + si) * VEG.length)];
        for (let n = 0; n < 5; n++) {
          const a = rnd(x * 7 + si, y * 5 + n) * Math.PI * 2, rr = n === 4 ? 0 : 0.1;
          V.push([b.cx + ox + Math.cos(a) * rr, by + 0.17 + (n === 4 ? 0.07 : 0), b.cz + oz + Math.sin(a) * rr, vk[0], vk[1], vk[2], rnd(n, x + y + si)]);
        }
      });
    }
  }
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const inst = (geo, mat, arr, fn, ci) => { if (!arr.length) return; const im = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((a, i) => { fn(a); im.setMatrixAt(i, m); if (ci !== undefined) im.setColorAt(i, col.set(a[ci])); }); scene.add(im); };
  const bx = a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.identity(), new THREE.Vector3(a[3], a[4], a[5]));
  inst(unit, new THREE.MeshLambertMaterial(), B, bx, 6);
  inst(unit, new THREE.MeshBasicMaterial(), L, bx, 6);
  inst(unit, new THREE.MeshLambertMaterial({ color: 0xcfe3ea, transparent: true, opacity: 0.22, depthWrite: false }), GL, bx);
  inst(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), V,
    a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.setFromEuler(e.set(a[6] * 3, a[6] * 6, a[5] > 1.5 ? 1.3 : 0)), new THREE.Vector3(a[4], a[4] * (a[5] > 1.5 ? 0.6 : 0.85), a[4] * a[5])), 3);
}

// ---------- bakery: 焼きたてパン（木のひな壇にカゴ、丸いパンを山盛り） ----------
if (bakeryCells.length) {
  const wood = [], baskets = [], buns = [];
  const BUN = [0xc98a3f, 0xb06a28, 0xdcae6a, 0x8f4f1e, 0xe8c58c, 0xa35a26];
  for (const [x, y] of bakeryCells) {
    const cx = x + .5, cz = y + .5, top = heightOf(x, y, 1.1);
    const low = Math.max(0.5, top - 0.35);
    wood.push([cx, low / 2, cz, 0.98, low, 0.98, 0x6b4426]);            // 下の台
    wood.push([cx, low + (top - low) / 2, cz, 0.5, top - low, 0.5, 0x7d5130]); // 上の段（真ん中が高い）
    const spots = [[-0.27, -0.27, low], [0.27, -0.27, low], [-0.27, 0.27, low], [0.27, 0.27, low], [0, 0, top]];
    spots.forEach(([ox, oz, by], si) => {
      baskets.push([cx + ox, by + 0.05, cz + oz, si === 4 ? 0.42 : 0.4, 0.1, si === 4 ? 0.42 : 0.4, 0xa77b45]);
      for (let b = 0; b < 5; b++) {
        const a = rnd(x * 7 + si, y * 5 + b) * Math.PI * 2, rr = b === 4 ? 0 : 0.1 + rnd(x + b, y + si) * 0.04;
        buns.push([cx + ox + Math.cos(a) * rr, by + 0.13 + (b === 4 ? 0.06 : 0), cz + oz + Math.sin(a) * rr,
          BUN[Math.floor(rnd(x * 3 + b, y * 11 + si) * BUN.length)], rnd(b, x * y + si)]);
      }
    });
  }
  const m = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const mk = (geo, mat, arr, fn) => { const im = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((a, i) => { fn(a); im.setMatrixAt(i, m); im.setColorAt(i, col.set(a[a.length === 7 ? 6 : 3])); }); scene.add(im); };
  const box = a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.identity(), new THREE.Vector3(a[3], a[4], a[5]));
  mk(unit, new THREE.MeshLambertMaterial(), wood, box);
  mk(unit, new THREE.MeshLambertMaterial(), baskets, box);
  // 丸いパン：ローポリの球を平たくつぶして、少し回す
  mk(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0x3a1a00 }), buns,
    a => m.compose(new THREE.Vector3(a[0], a[1], a[2]), q.setFromEuler(e.set(0, a[4] * 6, 0)), new THREE.Vector3(1.15, 0.7, 1.0)));
  // 売り場だけ少し暖かい光
  const c = bakeryCells.reduce((s, [x, y]) => [s[0] + x + .5, s[1] + y + .5], [0, 0]).map(v => v / bakeryCells.length);
  const warm = new THREE.PointLight(0xffb86b, 6, 9, 1.6); warm.position.set(c[0], 2.4, c[1]); scene.add(warm);
}

// ---------- registers: セルフレジ（白い本体・画面・読み取り台）。R=電源が入っている、4=電源が切れている ----------
if (regCells.length) {
  const isReg = (x, y) => { const c = tileAt(x, y); return c === 'R' || c === '4' || c === 'r'; };
  const white = new THREE.MeshLambertMaterial({ color: 0xe3e6ec }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2e37 });
  const scrOn = new THREE.MeshBasicMaterial({ color: 0xa9e2ff }), scrOff = new THREE.MeshLambertMaterial({ color: 0x050609, emissive: 0x04050a });
  const ledOn = new THREE.MeshBasicMaterial({ color: 0x5dff8a }), basketMat = new THREE.MeshLambertMaterial({ color: 0xc0392b });
  const part = (g, w, h, d, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.z = rz; g.add(m); return m; };
  for (const [x, y, t] of regCells) {
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    // 向き：背中合わせの相手がいたら反対側が正面。いなければ通れる側
    const dirs = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]];
    let ang = 0;
    const partner = dirs.find(([dx, dy]) => isReg(x + dx, y + dy));
    if (partner) { const [dx, dy] = partner; ang = dirs.find(([a, b]) => a === -dx && b === -dy)[2]; }
    else { const open = dirs.find(([dx, dy]) => !isSolid(x + dx, y + dy)); if (open) ang = open[2]; }
    g.rotation.y = ang;
    if (t === 'r') {                                              // 有人レジ（ふつうのレジ）
      part(g, 0.7, 0.92, 0.86, white, -0.1, 0.46, 0);             // レジ台
      part(g, 0.72, 0.04, 0.88, grey, -0.1, 0.94, 0);             // 天板
      part(g, 0.3, 0.1, 0.34, dark, 0.12, 1.0, 0.18);             // ドロア・スキャナー
      part(g, 0.08, 0.34, 0.08, grey, -0.3, 1.14, -0.05);         // モニターの支柱
      part(g, 0.05, 0.3, 0.42, dark, -0.3, 1.4, -0.05, 0.25);     // 店員側のモニター
      part(g, 0.04, 0.2, 0.3, scrOff, -0.275, 1.4, -0.05, 0.25);  // お客側の小さい表示（消えている）
      part(g, 0.1, 0.06, 0.2, dark, 0.2, 1.0, -0.26);             // カード読み取り機
      scene.add(g); continue;
    }
    const on = t === 'R';                                         // セルフレジ（縦長の本体、胸の高さに大きい画面）
    part(g, 0.44, 1.12, 0.68, white, -0.24, 0.56, 0);             // 本体
    part(g, 0.02, 0.5, 0.5, grey, -0.01, 0.66, 0);                // 前面パネル
    part(g, 0.02, 0.05, 0.22, dark, 0.005, 0.78, -0.1);           // お札の口
    part(g, 0.02, 0.07, 0.1, dark, 0.005, 0.6, -0.15);            // 小銭の口
    part(g, 0.02, 0.03, 0.18, dark, 0.005, 0.5, 0.12);            // レシートの口
    part(g, 0.34, 0.05, 0.6, grey, 0.14, 0.9, 0);                 // 読み取り台
    part(g, 0.22, 0.012, 0.26, dark, 0.14, 0.93, 0);              // スキャナーの窓
    part(g, 0.04, 0.24, 0.34, dark, -0.02, 1.02, 0);              // 縦のスキャナー
    part(g, 0.06, 0.6, 0.66, white, -0.1, 1.45, 0, 0.32);         // 画面のふち
    part(g, 0.04, 0.5, 0.56, on ? scrOn : scrOff, -0.075, 1.45, 0, 0.32); // 画面
    part(g, 0.14, 0.1, 0.16, dark, 0.1, 1.02, 0.3);               // カード読み取り機
    part(g, 0.04, 0.5, 0.04, grey, -0.4, 1.37, 0.3);              // ランプの柱
    if (on) {
      part(g, 0.09, 0.09, 0.09, ledOn, -0.4, 1.66, 0.3);          // 緑のランプ
      part(g, 0.26, 0.13, 0.36, basketMat, 0.16, 0.99, -0.12);    // 台の上のカゴ
      const l = new THREE.PointLight(0x9fdcff, 4.5, 9, 2); l.position.set(0.5, 1.5, 0); g.add(l);
    } else part(g, 0.09, 0.09, 0.09, dark, -0.4, 1.66, 0.3);
    scene.add(g);
  }
}

// ---------- サッカー台（壁ぞいの袋詰め台）：白い台、奥に低い板、ロール袋 ----------
if (sackerCells.length) {
  const white = new THREE.MeshLambertMaterial({ color: 0xe6e8ee }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x3a3f4a });
  const roll = new THREE.MeshLambertMaterial({ color: 0xd8dfd0 }), basketMat = new THREE.MeshLambertMaterial({ color: 0xc0392b });
  const part = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  for (const [x, y] of sackerCells) {
    const [dx, dy] = sackerBack(x, y);
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    g.rotation.y = Math.atan2(-dx, -dy);                          // 手前(+z)が通路、奥(-z)が壁
    part(g, 1.0, 0.82, 0.56, white, 0, 0.41, -0.2);               // 台
    part(g, 1.0, 0.04, 0.6, grey, 0, 0.84, -0.2);                 // 天板
    part(g, 1.0, 0.36, 0.04, white, 0, 1.04, -0.48);              // 奥の板
    part(g, 0.03, 0.2, 0.14, dark, 0.3, 1.1, -0.42);              // ロール袋の金具
    const rl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), roll);
    rl.rotation.z = Math.PI / 2; rl.position.set(0.2, 1.12, -0.36); g.add(rl);  // ロール袋
    if ((x * 7 + y * 3) % 3 === 0) part(g, 0.34, 0.13, 0.26, basketMat, -0.2, 0.93, -0.15); // 置きっぱなしのカゴ
    scene.add(g);
  }
}

// ---------- スイングドア（従業員の出入口）：ステンレスの両開き、窓とゴムの裾。近づくと押した側の反対へ開く ----------
const swingDoors = [];
if (swingCells.length) {
  const steel = new THREE.MeshPhongMaterial({ color: 0xaeb4bc, specular: 0x666666, shininess: 40 });
  const glass = new THREE.MeshLambertMaterial({ color: 0xc9d6de, emissive: 0x1a2228 }), rim = new THREE.MeshLambertMaterial({ color: 0x15171b });
  const kick = new THREE.MeshLambertMaterial({ color: 0x4a4e55 }), frameMat = new THREE.MeshLambertMaterial({ color: 0xcfc9b8 });
  const signTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const c = cv.getContext('2d');
    c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#c0262d'; c.fillRect(0, 0, 128, 22);
    c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('立入禁止', 64, 12);
    c.fillStyle = '#c0262d'; c.font = 'bold 13px sans-serif'; c.fillText('関係者以外', 64, 36); c.fillText('立ち入らないで', 64, 52);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const signMat = new THREE.MeshLambertMaterial({ map: signTex });
  const box = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  const kindAt = (x, y) => { const c = swingCells.find(q => q[0] === x && q[1] === y); return c ? (c[2] ? 'K' : 'P') : null; };
  for (const [x, y, locked] of swingCells) {
    // 左右が壁なら前後(z)に通り抜ける。そうでなければ90度回す
    const alongZ = !!(SOLID.has(tileAt(x - 1, y)) && tileAt(x - 1, y) !== 'K' || SOLID.has(tileAt(x + 1, y)) && tileAt(x + 1, y) !== 'K' || kindAt(x - 1, y) || kindAt(x + 1, y));
    const [wx, wy] = alongZ ? [1, 0] : [0, 1], me = locked ? 'K' : 'P';
    if (kindAt(x - wx, y - wy) === me) continue;                  // 2マス続きなら、1つ目のマスでまとめて作る
    const n = kindAt(x + wx, y + wy) === me ? 2 : 1, half = n / 2;
    const g = new THREE.Group(); g.position.set(x + .5 + wx * (half - .5), 0, y + .5 + wy * (half - .5)); scene.add(g);
    g.rotation.y = alongZ ? 0 : Math.PI / 2;
    box(g, 0.05, 2.3, 0.12, frameMat, -half + 0.025, 1.15, 0); box(g, 0.05, 2.3, 0.12, frameMat, half - 0.025, 1.15, 0); box(g, n, 0.06, 0.12, frameMat, 0, 2.27, 0);
    const lw = half - 0.06;                                        // 戸1枚の幅
    const leaves = [-1, 1].map(side => {
      const hinge = new THREE.Group(); hinge.position.set(side * (half - 0.05), 0, 0); g.add(hinge);
      const cx = -side * (lw / 2 + 0.003);                         // 戸の中心（ちょうつがいから内側へ）
      box(hinge, lw, 2.15, 0.04, steel, cx, 1.1, 0);               // ステンレスの戸
      box(hinge, lw * 0.5, 0.36, 0.05, rim, cx, 1.5, 0);           // 窓の黒いふち
      box(hinge, lw * 0.5 - 0.04, 0.32, 0.055, glass, cx, 1.5, 0); // くもりガラスの窓
      box(hinge, lw - 0.04, 0.45, 0.05, kick, cx, 0.25, 0);        // 裾のゴム
      if (locked && side === -1) box(hinge, Math.min(0.3, lw * 0.6), 0.15, 0.06, signMat, cx, 1.12, 0); // 立入禁止の札
      return { hinge, side };
    });
    swingDoors.push({ cx: g.position.x, cz: g.position.z, alongZ, half, locked, leaves, a: 0, dir: 1 });
  }
}
// ---------- 引き戸（トイレ）：近づくと壁の中へすべって開く。封鎖されたものは閉じたまま ----------
const slideDoors = [];
if (slideCells.length) {
  const panelMat = new THREE.MeshLambertMaterial({ color: 0xd9cfbd }), dark = new THREE.MeshLambertMaterial({ color: 0x2f3238 });
  const railMat = new THREE.MeshLambertMaterial({ color: 0x8d93a0 });
  const wcTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const c = cv.getContext('2d');
    c.fillStyle = '#2b5fae'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#fff'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WC', 32, 33);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const wcMat = new THREE.MeshLambertMaterial({ map: wcTex });
  const box = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  for (const [x, y, shut] of slideCells) {
    // 左右(x)が壁なら前後(z)に通り抜ける。戸は幅の向き(ローカルx)に、壁のある側へすべる
    const alongZ = SOLID.has(tileAt(x - 1, y)) || SOLID.has(tileAt(x + 1, y));
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5); g.rotation.y = alongZ ? 0 : Math.PI / 2; scene.add(g);
    // ローカル+xの先が壁なら+x側へ、そうでなければ-x側へ引く
    const px = alongZ ? [x + 1, y] : [x, y - 1];
    const pull = SOLID.has(tileAt(px[0], px[1])) ? 1 : -1;
    box(g, 1.0, 0.06, 0.1, railMat, 0, 2.22, 0.06);                 // 上のレール
    const panel = new THREE.Group(); g.add(panel);
    box(panel, 0.92, 2.15, 0.04, panelMat, 0, 1.08, 0.06);          // 戸
    box(panel, 0.03, 0.32, 0.06, dark, -pull * 0.36, 1.0, 0.06);    // 取っ手（引く側の反対の端）
    box(panel, 0.18, 0.18, 0.05, wcMat, 0, 1.6, 0.06);              // WCの札
    slideDoors.push({ cx: x + .5, cz: y + .5, alongZ, shut, pull, panel, a: 0 });
  }
}
function updateDoors(dt) {
  for (const d of slideDoors) {
    if (d.shut) continue;
    let target = 0;
    const who = [[p.x, p.z]]; if (monsterOn) who.push([mon.x, mon.z]);
    for (const [wx, wz] of who) {
      const lz = d.alongZ ? wz - d.cz : wx - d.cx, lx = d.alongZ ? wx - d.cx : d.cz - wz;
      if (Math.abs(lz) < 1.3 && Math.abs(lx) < 0.7) target = 0.88;
    }
    d.a += (target - d.a) * Math.min(1, dt * (target ? 6 : 2.5));
    d.panel.position.x = d.pull * d.a;
  }
  for (const d of swingDoors) {
    if (d.locked) continue;
    const who = [[p.x, p.z]]; if (monsterOn) who.push([mon.x, mon.z]);
    let target = 0;
    for (const [wx, wz] of who) {
      const lz = d.alongZ ? wz - d.cz : wx - d.cx, lx = d.alongZ ? wx - d.cx : d.cz - wz;
      if (Math.abs(lz) < 1.3 && Math.abs(lx) < d.half + 0.2) { if (d.a < 0.05) d.dir = lz > 0 ? 1 : -1; target = 1.35; }
    }
    d.a += (target - d.a) * Math.min(1, dt * (target ? 7 : 3));    // 開くのは速く、閉じるのはゆっくり
    for (const l of d.leaves) l.hinge.rotation.y = -l.side * d.dir * d.a;
  }
}

// ---------- 出入口の扉：ガラスの自動ドア（右・左）とシャッター（搬入口）。上に誘導灯の箱。本物の出口だけ点灯 ----------
const exitDoors = [];
{
  const box = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  const alu = new THREE.MeshPhongMaterial({ color: 0x8c939c, specular: 0x555555, shininess: 30 });
  const glass = new THREE.MeshPhongMaterial({ color: 0x7fa6b4, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.32, depthWrite: false });
  const sealMat = new THREE.MeshLambertMaterial({ color: 0x8b2e2e });
  const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t; };
  // シャッター：横の溝が入った灰色の板
  const shutterTex = canvasTex(32, 64, g => { g.fillStyle = '#8d929a'; g.fillRect(0, 0, 32, 64); for (let y = 0; y < 64; y += 4) { g.fillStyle = '#6c717a'; g.fillRect(0, y, 32, 1); g.fillStyle = '#a4a9b0'; g.fillRect(0, y + 1, 32, 1); } });
  shutterTex.wrapS = shutterTex.wrapT = THREE.RepeatWrapping;
  const shutterMat = new THREE.MeshLambertMaterial({ map: shutterTex });
  const label = (txt, bg, fg) => new THREE.MeshLambertMaterial({ map: canvasTex(128, 32, g => { g.fillStyle = bg; g.fillRect(0, 0, 128, 32); g.fillStyle = fg; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 17); }) });
  // 誘導灯：緑の地に白い走る人と「出口」
  const signTex = canvasTex(96, 36, g => {
    g.fillStyle = '#12a04a'; g.fillRect(0, 0, 96, 36); g.fillStyle = '#f4fff6';
    g.fillRect(4, 4, 26, 28); g.fillStyle = '#12a04a';                           // 白い戸口
    g.beginPath(); g.arc(17, 10, 3, 0, 7); g.fill();                             // 頭
    g.lineWidth = 3; g.strokeStyle = '#12a04a'; g.beginPath();
    g.moveTo(16, 14); g.lineTo(13, 22); g.lineTo(8, 29); g.moveTo(13, 22); g.lineTo(19, 25); g.lineTo(20, 31);   // 胴と脚
    g.moveTo(9, 16); g.lineTo(16, 14); g.lineTo(23, 18); g.stroke();             // 腕
    g.fillStyle = '#f4fff6'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('出口', 62, 19);
  });
  const signOn = new THREE.MeshBasicMaterial({ map: signTex });
  const signOff = new THREE.MeshLambertMaterial({ map: signTex, color: 0x2a332c });
  const signBody = new THREE.MeshLambertMaterial({ color: 0xd8dadc });
  for (const e of Object.values(EXITS)) {
    const n = e.cells.length, g = new THREE.Group();
    g.position.set(e.cx, 0, e.cz); g.rotation.y = e.alongX ? 0 : Math.PI / 2; scene.add(g);
    // ローカル z の向き：内側（店の中）を +z にそろえる
    const inLocal = e.alongX ? e.inZ : -e.inX;
    const d = { e, g, a: 0, panels: [], shutter: null, seal: null };
    if (e.kind === 'auto') {
      box(g, 0.08, 2.3, 0.14, alu, -n / 2 + 0.04, 1.15, 0); box(g, 0.08, 2.3, 0.14, alu, n / 2 - 0.04, 1.15, 0); box(g, n, 0.1, 0.16, alu, 0, 2.27, 0);
      for (const side of [-1, 1]) {
        const pg = new THREE.Group(); g.add(pg); const w = n / 2 - 0.06;
        box(pg, w, 2.12, 0.03, glass, side * w / 2, 1.1, 0);
        box(pg, w, 0.06, 0.05, alu, side * w / 2, 2.15, 0); box(pg, w, 0.1, 0.05, alu, side * w / 2, 0.07, 0);
        box(pg, 0.05, 2.15, 0.05, alu, side * (w - 0.025), 1.1, 0); box(pg, 0.05, 2.15, 0.05, alu, side * 0.025, 1.1, 0);
        d.panels.push({ pg, side, w });
      }
      const st = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), label('自動ドア', '#e8eef2', '#2a5a8a'));
      st.position.set(0, 1.05, inLocal * 0.04); st.rotation.y = inLocal > 0 ? 0 : Math.PI; g.add(st);
      // 旧出入口の封鎖（解放済みで、その回に使うときだけ外す）
      if (e.name === 'left') { d.seal = new THREE.Group(); g.add(d.seal); box(d.seal, n - 0.1, 2.3, 0.2, sealMat, 0, 1.15, inLocal * 0.2); box(d.seal, n, 0.25, 0.1, stripe, 0, 1.0, inLocal * 0.33); box(d.seal, n, 0.25, 0.1, stripe, 0, 1.6, inLocal * 0.33); }
    } else {
      d.shutter = box(g, n, 2.3, 0.08, shutterMat, 0, 1.15, 0);
      shutterTex.repeat.set(n, 1);
      box(g, n, 0.08, 0.12, alu, 0, 0.04, 0);                     // 下の座
      const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), label('搬入口', '#e8c82a', '#222'));
      lb.position.set(0, 1.7, inLocal * 0.06); lb.rotation.y = inLocal > 0 ? 0 : Math.PI; g.add(lb); d.label = lb;
    }
    // 誘導灯の箱（扉の上、内側の面）
    const sg = new THREE.Group(); sg.position.set(0, 2.62, inLocal * 0.56); g.add(sg);
    box(sg, 0.7, 0.28, 0.1, signBody, 0, 0, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.24), signOff); face.position.z = inLocal * 0.051; face.rotation.y = inLocal > 0 ? 0 : Math.PI; sg.add(face);
    d.sign = face;
    d.signPos = new THREE.Vector3(e.cx + (e.alongX ? 0 : e.inX * 0.9), 2.4, e.cz + (e.alongX ? e.inZ * 0.9 : 0));
    exitDoors.push(d);
  }
  var exitLight = new THREE.PointLight(0x3dff7a, 4, 7, 2); exitLight.position.set(0, -10, 0); scene.add(exitLight);
  var setExitSigns = name => {
    for (const d of exitDoors) d.sign.material = d.e.name === name ? signOn : signOff;
    const cur = exitDoors.find(d => d.e.name === name);
    if (cur) exitLight.position.copy(cur.signPos); else exitLight.position.set(0, -10, 0);
  };
  var setSeal = sealed => { const d = exitDoors.find(d => d.seal); if (d) d.seal.visible = sealed; };
}
function updateExitDoors(dt) {
  for (const d of exitDoors) {
    const open = openCells.has(d.e.cells[0][0] + ',' + d.e.cells[0][1]);
    const near = Math.hypot(p.x - d.e.cx, p.z - d.e.cz) < 2.6;
    const target = open && (d.e.kind === 'shutter' || near) ? 1 : 0;
    d.a += (target - d.a) * Math.min(1, dt * (d.e.kind === 'shutter' ? 2 : target ? 5 : 2.5));
    for (const q of d.panels) q.pg.position.x = q.side * q.w * 0.95 * d.a;
    if (d.shutter) { const k = Math.max(0.04, 1 - d.a); d.shutter.scale.y = 2.3 * k; d.shutter.position.y = 2.3 - 2.3 * k / 2; d.label.visible = d.a < 0.5; }
  }
}

// ---------- 天井から吊るした番号札（R1, R2…、セルフレジは「セルフ」） ----------
if (regCells.length) {
  const sorted = [...regCells].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x555a63 });
  sorted.forEach(([x, y, t], i) => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 80;
    const c = cv.getContext('2d');
    c.fillStyle = '#1d2027'; c.beginPath(); c.roundRect(4, 4, 120, 72, 30); c.fill();
    c.strokeStyle = '#e8e8e8'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#f2f2f2'; c.font = 'bold 40px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('R' + (i + 1), 64, 34);
    c.font = 'bold 15px sans-serif'; c.fillStyle = t === 'R' ? '#6dff9a' : t === 'r' ? '#bbb' : '#8fd3ff';
    c.fillText(t === 'r' ? 'レジ' : t === 'R' ? 'セルフ 利用可' : 'セルフ', 64, 62);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: t === 'R' ? 0xffffff : 0x9a9a9a });
    for (const r of [0, Math.PI]) {                                // 両面（裏返しの文字にならないよう2枚）
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.39), mat);
      m.position.set(x + .5 + (r ? -0.001 : 0.001) * 0, 2.35, y + .5 + (r ? -0.012 : 0.012)); m.rotation.y = r; scene.add(m);
    }
    for (const dx of [-0.22, 0.22]) { const w = new THREE.Mesh(unit, poleMat); w.scale.set(0.015, H - 2.55, 0.015); w.position.set(x + .5 + dx, (H + 2.55) / 2, y + .5); scene.add(w); }
  });
}

// ---------- レジ台: 有人レジの手前＝商品を置くベルト、それ以外＝袋詰め台 ----------
if (deskCells.length) {
  const white = new THREE.MeshLambertMaterial({ color: 0xe3e6ec }), grey = new THREE.MeshLambertMaterial({ color: 0x8d93a0 }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2e37 });
  const belt = new THREE.MeshLambertMaterial({ color: 0x3a3f4a }), basketMat = new THREE.MeshLambertMaterial({ color: 0xc0392b }), bag = new THREE.MeshLambertMaterial({ color: 0xcfd6c8 });
  const part = (g, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m; };
  for (const [x, y] of deskCells) {
    const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5);
    const isBelt = tileAt(x, y + 1) === 'r';
    part(g, 0.88, 0.86, 0.9, white, 0, 0.43, 0);                  // 台の本体
    if (isBelt) {
      part(g, 0.7, 0.03, 0.9, belt, 0, 0.88, 0);                  // ベルト
      for (let i = 0; i < 5; i++) part(g, 0.7, 0.012, 0.03, grey, 0, 0.9, -0.36 + i * 0.18); // ベルトの筋
      part(g, 0.09, 0.05, 0.92, grey, -0.4, 0.9, 0); part(g, 0.09, 0.05, 0.92, grey, 0.4, 0.9, 0); // 縁
      part(g, 0.34, 0.12, 0.26, basketMat, 0, 1.0, -0.15);        // お客のカゴ
    } else {
      part(g, 0.9, 0.04, 0.92, grey, 0, 0.88, 0);                 // 天板
      part(g, 0.06, 0.34, 0.06, grey, 0.3, 1.07, 0.3);            // レジ袋スタンド
      part(g, 0.16, 0.2, 0.05, bag, 0.3, 1.1, 0.3);               // 袋
      part(g, 0.3, 0.1, 0.24, basketMat, -0.12, 0.97, -0.1);      // 置かれたカゴ
    }
    scene.add(g);
  }
}

// ---------- lights (emissive tubes + nearest point lights) ----------
{
  const tube = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.05, 0.18), new THREE.MeshBasicMaterial({ color: 0xe8f4ff }), lightsOn.length);
  const m = new THREE.Matrix4();
  lightsOn.forEach((l, i) => { m.makeTranslation(l.x + .5, H - 0.04, l.y + .5); tube.setMatrixAt(i, m); });
  scene.add(tube);
}
const pool = Array.from({ length: 8 }, () => { const l = new THREE.PointLight(0xdbeaff, 9, 13, 2); l.position.set(0, -10, 0); scene.add(l); return l; });
const flash = new THREE.SpotLight(0xfff2cc, 2.2, 16, 0.5, 0.6, 0.8);
flash.position.set(0.1, -0.1, 0.6); // 少し後ろから照らして、壁に近づいても白飛びしにくくする
flash.target.position.set(0, 0, -1);
camera.add(flash, flash.target);

// ---------- player ----------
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
const p = Object.assign(findSpot(), { pitch: 0, bob: 0 });
let state = 'wait'; // wait → play → caught
const keys = {};
let flashOn = true, running = false, monsterOn = true;
function setMonster(v) { monsterOn = v; mMesh.visible = v; $('mon').textContent = v ? '👻 ON' : '👻 OFF'; }
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyF') { flashOn = !flashOn; } if (e.code === 'KeyM') setMonster(!monsterOn); });
addEventListener('keyup', e => { keys[e.code] = false; });
const stick = { x: 0, y: 0 };

function blockedAt(nx, nz) {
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
function move(dx, dz) {
  if (!blockedAt(p.x + dx, p.z)) p.x += dx;
  if (!blockedAt(p.x, p.z + dz)) p.z += dz;
}

// ---------- input ----------
const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (touch) document.body.classList.add('touch');
function look(dx, dy, s) { p.yaw -= dx * s; p.pitch = Math.max(-1.2, Math.min(1.2, p.pitch - dy * s)); }
let locked = false;
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
addEventListener('mousemove', e => { if (locked) look(e.movementX, e.movementY, 0.0024); else if (e.buttons === 1 && !touch) look(e.movementX, e.movementY, 0.0035); });
// 開始画面で選んだ出入口から入る。出口は毎回ランダム（右・搬入口、解放済みなら左も）。入った扉が出口になることもある
let startName = 'right', exitName = 'right', tourMode = false;
function begin(name) {
  if (name === 'left' && !leftUnlocked) return;
  startName = name;
  const cand = ['right', 'dock', ...(leftUnlocked ? ['left'] : [])].filter(n => EXITS[n]);
  exitName = cand[Math.floor(Math.random() * cand.length)];
  openCells.clear(); setExitSigns(exitName);
  setSeal(!(leftUnlocked && (startName === 'left' || exitName === 'left')));
  Object.assign(p, entranceSpot(name), { pitch: 0 });
  setMonster(!tourMode); spawnMonster(); newList();
  state = 'play'; startTime = performance.now();
  $('start').style.display = 'none'; $('over').style.display = 'none'; $('win').style.display = 'none';
  $('memo').style.display = 'block';
  if (!touch) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
}
function showStart() {
  state = 'wait'; $('over').style.display = 'none'; $('win').style.display = 'none'; $('memo').style.display = 'none';
  $('start').style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
$('goR').addEventListener('click', e => { e.stopPropagation(); begin('right'); });
$('goL').addEventListener('click', e => { e.stopPropagation(); begin('left'); });
if (!leftUnlocked) $('goL').classList.add('lock');
canvas.addEventListener('click', () => { if (!touch && $('start').style.display === 'none' && !locked) { try { canvas.requestPointerLock(); } catch (e) {} } });
$('fl').addEventListener('pointerdown', e => { e.stopPropagation(); flashOn = !flashOn; });
$('mon').addEventListener('pointerdown', e => { e.stopPropagation(); setMonster(!monsterOn); });
$('tour').addEventListener('click', e => { e.stopPropagation(); tourMode = !tourMode; $('tour').classList.toggle('on', tourMode); $('tour').textContent = '見学モード（怪異なし）：' + (tourMode ? 'ON' : 'OFF'); });
$('how').textContent = touch ? '左をなぞって移動、右をなぞって見回し、右上の🔦で懐中電灯' : 'WASD / 矢印キーで移動、マウスで見回し（ドラッグでも可）、Shiftで走る、Fで懐中電灯、Escでカーソル解除';
$('goR').textContent = '右の出入口から入る';
$('goL').innerHTML = leftUnlocked ? '左の出入口（旧出入口）から入る' : '🔒 左の出入口（旧出入口）<small>旧出入口の鍵を手に入れると選べる</small>';
// touch zones
const sk = $('stick'), kb = $('knob');
let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
$('zl').addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; sy = e.clientY; e.target.setPointerCapture(sid); sk.style.display = 'block'; sk.style.left = sx + 'px'; sk.style.top = sy + 'px'; });
$('zl').addEventListener('pointermove', e => {
  if (e.pointerId !== sid) return; let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 45;
  if (l > m) { dx *= m / l; dy *= m / l; } stick.x = dx / m; stick.y = dy / m; kb.style.left = (30 + dx) + 'px'; kb.style.top = (30 + dy) + 'px';
});
const endS = e => { if (e.pointerId !== sid) return; sid = null; stick.x = stick.y = 0; sk.style.display = 'none'; kb.style.left = kb.style.top = '30px'; };
$('zl').addEventListener('pointerup', endS); $('zl').addEventListener('pointercancel', endS);
$('zr').addEventListener('pointerdown', e => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; e.target.setPointerCapture(lid); });
$('zr').addEventListener('pointermove', e => { if (e.pointerId !== lid) return; look(e.clientX - lx, e.clientY - ly, 0.0055); lx = e.clientX; ly = e.clientY; });
const endL = e => { if (e.pointerId === lid) lid = null; };
$('zr').addEventListener('pointerup', endL); $('zr').addEventListener('pointercancel', endL);

// ---------- monster: 見つめている間は動かない ----------
function artTex(rows) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = PALETTE[ch]; g.fillRect(x, y, 1, 1); }));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
const texFar = artTex(MONSTER.far), texNear = artTex(MONSTER.near);
const mMat = new THREE.MeshLambertMaterial({ map: texFar, emissiveMap: texFar, emissive: 0xffffff, emissiveIntensity: 0.3, transparent: true, alphaTest: 0.5 });
const mMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.9), mMat);
scene.add(mMesh);
const mon = { x: 0, z: 0, watched: false, speed: 2.4 };
const dist = new Int16Array(W * D);
let distFor = -1;
const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < D && !isSolid(x, y);
function bfs(cx, cy) {
  dist.fill(-1); const q = [cx + cy * W]; dist[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], x = c % W, y = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (walkable(nx, ny) && dist[nx + ny * W] < 0) { dist[nx + ny * W] = dist[c] + 1; q.push(nx + ny * W); }
    }
  }
  distFor = cx + cy * W;
}
function spawnMonster() {
  // やるたびにランダム。「怪異の出現」の目印があればその中から、なければスタートから遠い床（歩いて25〜80マス）から選ぶ
  const marks = map.marks.filter(m => m.kind === 'monster');
  bfs(Math.floor(p.x), Math.floor(p.z));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  let cand = marks.filter(m => dist[m.x + m.y * W] >= 12).map(m => [m.x, m.y]);
  if (!cand.length) {
    for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
      const d = dist[x + y * W]; if (d >= 25 && d <= 80 && tiles[y][x] === '_') cand.push([x, y]);
    }
  }
  if (!cand.length) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (dist[x + y * W] >= 10 && tiles[y][x] === '_') cand.push([x, y]);
  const c = pick(cand);
  if (c) { mon.x = c[0] + .5; mon.z = c[1] + .5; }
  distFor = -1;
}
function hasLOS(ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, gx = Math.floor(x), gz = Math.floor(z);
    if (sightHeight(gx, gz) < 1.5) continue;
    const b = SB[gx + ',' + gz];
    if (!b || inBox(b, x, z)) return false;
  }
  return true;
}
const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tmp = new THREE.Vector3();
function isWatched() {
  camera.updateMatrixWorld(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
  const seen = [0.2, 0.95, 1.7].some(y => frustum.containsPoint(tmp.set(mon.x, y, mon.z)));
  return seen && hasLOS(p.x, p.z, mon.x, mon.z);
}
function updateMonster(dt) {
  mon.watched = isWatched();
  const d = Math.hypot(p.x - mon.x, p.z - mon.z);
  if (!mon.watched && state === 'play') {
    let tx = p.x, tz = p.z;
    const mc = Math.floor(mon.x) + Math.floor(mon.z) * W, pcx = Math.floor(p.x), pcy = Math.floor(p.z);
    if (distFor !== pcx + pcy * W) bfs(pcx, pcy);
    if (mc !== distFor) {
      const mx = Math.floor(mon.x), my = Math.floor(mon.z), cur = dist[mc];
      let found = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = mx + dx, ny = my + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < D && dist[nx + ny * W] >= 0 && dist[nx + ny * W] === cur - 1) { tx = nx + .5; tz = ny + .5; found = true; break; }
      }
      if (!found) { tx = mon.x; tz = mon.z; }
    }
    const l = Math.hypot(tx - mon.x, tz - mon.z);
    if (l > 0.001) { const st = Math.min(l, mon.speed * dt); mon.x += (tx - mon.x) / l * st; mon.z += (tz - mon.z) / l * st; }
  }
  mMesh.position.set(mon.x, 0.95, mon.z);
  mMesh.rotation.y = Math.atan2(p.x - mon.x, p.z - mon.z);
  const tx = d < 3.5 ? texNear : texFar;
  if (mMat.map !== tx) { mMat.map = mMat.emissiveMap = tx; mMat.needsUpdate = true; }
  if (state === 'play' && d < 0.75) onCatch();
}
function caught() {
  state = 'caught'; $('over').style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
function retry() { showStart(); }  // やり直しは開始画面から（入る扉を選び直す）
$('over').addEventListener('click', retry);
spawnMonster();

// ---------- 本筋：買い物メモ → 棚から取る → 動くセルフレジで会計 → 出入口から脱出 ----------
const CAT_NAME = { a: 'お菓子', b: '飲料', c: '冷凍食品', d: '精肉', e: 'お惣菜', f: '日用品', g: 'お酒', h: '野菜・果物', i: 'パン', j: '水産', k: '卵', l: '乳製品', m: '調味料', o: '雑誌', q: 'ベーカリー' };
const ITEMS = { a: ['ポテトチップス', 'チョコレート'], b: ['お茶 2L', '炭酸水'], c: ['冷凍うどん', 'カップアイス'], d: ['豚こま肉', '鶏もも肉'], e: ['から揚げ弁当', 'ポテトサラダ'],
  f: ['トイレットペーパー', '歯みがき粉'], g: ['缶ビール', '日本酒'], h: ['キャベツ', 'にんじん'], i: ['食パン'], j: ['鮭の切り身', 'マグロの刺身'], k: ['卵 10個入り'],
  l: ['牛乳', 'ヨーグルト'], m: ['しょうゆ', 'マヨネーズ'], o: ['週刊誌'], q: ['焼きたてメロンパン'] };
const LIST_N = 3;
// 怪異ごとの「捕まったときの結果」：hurt=体力が1減る（0で最初から） / steal=カゴの商品を1つ取られる（カゴが空なら最初から） / restart=すぐ最初から
const MONSTER_KIND = { name: 'のっぺり', onCatch: 'hurt' };
const HP_MAX = 3, SAFE_SEC = 3;
let hp = HP_MAX, safeT = 0;              // safeT：捕まらない残り時間（ゲーム内の秒）
function renderHp() { $('hp').textContent = '体力 ' + '♥'.repeat(Math.max(0, hp)) + '♡'.repeat(HP_MAX - Math.max(0, hp)); }
function hurtFlash() { const el = $('hurt'); el.style.transition = 'none'; el.style.opacity = 1; requestAnimationFrame(() => { el.style.transition = 'opacity .9s'; el.style.opacity = 0; }); }
function onCatch() {
  if (safeT > 0) return;
  const how = MONSTER_KIND.onCatch;
  if (how === 'hurt') {
    hp--; renderHp();
    if (hp <= 0) return caught();
    toast(`${MONSTER_KIND.name}に触れられた……体力が減った`);
  } else if (how === 'steal') {
    const got = list.filter(i => i.got);
    if (!got.length) return caught();
    const it = got[Math.floor(Math.random() * got.length)]; it.got = false;
    if (paid) paid = false;                                  // 会計後に取られたら、取り直して会計し直し
    renderMemo(); toast(`${MONSTER_KIND.name}に${it.name}を取られた`);
  } else return caught();
  hurtFlash(); safeT = SAFE_SEC; spawnMonster();   // 怪異は離れた所へ消える。少しの間は捕まらない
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
let list = [], paid = false, startTime = 0;
function newList() {
  const cats = Object.keys(catCells).sort((a, b) => Math.random() - 0.5).slice(0, LIST_N);
  list = cats.map(k => ({ k, name: ITEMS[k][Math.floor(Math.random() * ITEMS[k].length)], got: false }));
  paid = false; startTime = performance.now(); hp = HP_MAX; safeT = 0; renderHp(); renderMemo();
}
function renderMemo() {
  const all = list.every(i => i.got);
  $('memo').innerHTML = '<h3>買い物メモ</h3>' + list.map(i => `<div class="${i.got ? 'done' : ''}">${i.got ? '☑' : '☐'} ${i.name} <span class="sub">（${CAT_NAME[i.k]}）</span></div>`).join('')
    + `<div class="step ${paid ? 'done' : ''}">${paid ? '☑' : '☐'} 動くセルフレジで会計 <span class="sub">（R1）</span></div>`
    + `<div class="${paid ? '' : 'sub'}">☐ 緑の誘導灯の出口から出る</div>` + (all && !paid ? '<div class="sub">全部そろった。レジへ</div>' : '');
}
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = 0, 1600); }
// いま近くでできること
function nearAction() {
  if (state !== 'play') return null;
  for (const it of list) {
    if (it.got) continue;
    for (const [x, y] of catCells[it.k]) {
      const b = SB[x + ',' + y] || { cx: x + .5, cz: y + .5, sx: 1, sz: 1 };
      const qx = Math.max(b.cx - b.sx / 2, Math.min(p.x, b.cx + b.sx / 2)), qz = Math.max(b.cz - b.sz / 2, Math.min(p.z, b.cz + b.sz / 2));
      if (Math.hypot(p.x - qx, p.z - qz) < 1.05) return { type: 'take', it, label: `${it.name}を取る` };
    }
  }
  if (regCell && !paid && Math.hypot(p.x - regCell[0] - .5, p.z - regCell[1] - .5) < 1.3)
    return list.every(i => i.got) ? { type: 'pay', label: '会計する' } : { type: 'none', label: 'まだメモの物がそろっていない' };
  return null;
}
function doAction() {
  const a = nearAction(); if (!a) return;
  if (a.type === 'take') { a.it.got = true; toast(`${a.it.name}をカゴに入れた`); renderMemo(); }
  else if (a.type === 'pay') { paid = true; EXITS[exitName].cells.forEach(([x, y]) => openCells.add(x + ',' + y)); toast('ピッ……会計が終わった。緑の誘導灯の出口へ'); renderMemo(); }
}
function win() {
  state = 'win'; const t = (performance.now() - startTime) / 1000;
  $('wintime').textContent = `かかった時間 ${Math.floor(t / 60)}分${Math.floor(t % 60)}秒`; $('win').style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
function updateGoal() {
  const a = nearAction();
  $('prompt').style.display = a ? 'block' : 'none';
  if (a) $('prompt').textContent = a.type === 'none' ? a.label : (touch ? '' : 'E：') + a.label;
  $('act').style.display = touch && a && a.type !== 'none' ? 'flex' : 'none';
  if (a && a.type !== 'none') $('act').textContent = a.type === 'pay' ? '会計' : '取る';
  if (state === 'play' && paid && EXITS[exitName].cells.some(([x, y]) => x === Math.floor(p.x) && y === Math.floor(p.z))) win();
}
addEventListener('keydown', e => { if (e.code === 'KeyE' || e.code === 'Space') doAction(); });
$('act').addEventListener('pointerdown', e => { e.stopPropagation(); doAction(); });
$('win').addEventListener('click', retry);
newList();

// ---------- minimap ----------
const mini = $('mini'), MS = 3;
mini.width = W * MS; mini.height = D * MS;
const base = document.createElement('canvas'); base.width = mini.width; base.height = mini.height;
{
  const g = base.getContext('2d');
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    const t = tiles[y][x]; if (t === '.') continue;
    g.fillStyle = blocked.has(x + ',' + y) ? '#a33' : t === '#' ? '#778' : SHELF.includes(t) ? '#' + SHELF_COL[t].toString(16).padStart(6, '0') : t === 'q' ? '#b8742e' : SOLID.has(t) ? '#a86' : (FLOOR_COL[t] || '#333');
    g.fillRect(x * MS, y * MS, MS, MS);
  }
}
function drawMini() {
  const g = mini.getContext('2d'); g.drawImage(base, 0, 0);
  g.fillStyle = '#ff0'; g.beginPath(); g.arc(p.x * MS, p.z * MS, 3, 0, 7); g.fill();
  g.strokeStyle = '#ff0'; g.beginPath(); g.moveTo(p.x * MS, p.z * MS); g.lineTo(p.x * MS - Math.sin(p.yaw) * 9, p.z * MS - Math.cos(p.yaw) * 9); g.stroke();
}

// ---------- loop ----------
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let fx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + stick.x;
  let fz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) + stick.y;
  if (keys.ArrowLeft) p.yaw += 1.9 * dt; if (keys.ArrowRight) p.yaw -= 1.9 * dt;
  if (keys.ArrowUp) fz -= 1; if (keys.ArrowDown) fz += 1;
  const l = Math.hypot(fx, fz); if (l > 1) { fx /= l; fz /= l; }
  const sp = ((keys.ShiftLeft || keys.ShiftRight) ? 5.2 : 3.0) * dt;
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  move((fx * c + fz * s) * sp, (-fx * s + fz * c) * sp);
  if (l > 0.05) p.bob += dt * ((keys.ShiftLeft || keys.ShiftRight) ? 11 : 7.5);
  camera.position.set(p.x, EYE + Math.sin(p.bob) * 0.025 * Math.min(1, l), p.z);
  camera.rotation.set(p.pitch, p.yaw, 0);
  flash.visible = flashOn;
  // nearest ceiling lights
  const ds = lightsOn.map(q => ({ q, d: (q.x + .5 - p.x) ** 2 + (q.y + .5 - p.z) ** 2 })).sort((a, b) => a.d - b.d);
  pool.forEach((pl, i) => { const q = ds[i]; if (q) pl.position.set(q.q.x + .5, H - 0.3, q.q.y + .5); });
  updateDoors(dt); updateExitDoors(dt);
  updateGoal();
  if (state === 'play') safeT = Math.max(0, safeT - dt);
  if (!monsterOn) mon.watched = false;
  else if (state !== 'wait') updateMonster(dt); else mMesh.position.set(mon.x, 0.95, mon.z);
  renderer.render(scene, camera);
  drawMini();
  $('pos').textContent = `x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}`;
  requestAnimationFrame(frame);
}
window.__dbg = { EXITS, openCells, get exitName() { return exitName; }, get startName() { return startName; }, begin, showStart, exitDoors, leftUnlocked, get safeLeft() { return safeT; }, onCatch, get hp() { return hp; }, MONSTER_KIND, get list() { return list; }, get paid() { return paid; }, doAction, nearAction, catCells, regCell, swingDoors, slideDoors, p, camera, scene, mon, SB, blockedAt, get state() { return state; }, retry };
requestAnimationFrame(frame);
