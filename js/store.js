// 店の床と壁：床の模様、天井、マスごとの箱（ブロック）、壁と貼り紙。売り場やレジで使うマスの一覧もここで集める
import * as THREE from '../vendor/three.module.js';
import { H, SHELF, FLOOR_COL, rnd, W, D, tiles, blocked, tileAt, isSolid, heightOf, seams } from './map.js';
import { scene } from './scene.js';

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
const cartCells = [], wallCells = [], shelfCells = [], bakeryCells = [], regCells = [], deskCells = [], sackerCells = [], swingCells = [], slideCells = [];
const stripe = stripeMat(), stripedMeshes = [];
const tapeMeshes = {}, eatCells = [];   // 規制テープ（薬局のテープは鍵で外すと消す）、イートインのマス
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
  else if (t === 'Z') cartCells.push([x, y]);   // カート置き場：見た目は下（入れ子に並んだカート）
  else if ('6789'.includes(t)) add(heightOf(x, y, 1.0), [0x4f5f72, 0x6a5466, 0x4f6a62, 0x5a5470]['6789'.indexOf(t)]);
  else if (t === '5') { /* コピー機・両替機・電子レンジのコーナー（見た目は js/registers.js） */ }   // 新しい仮ブロック（中身はあとで決める。いまは灰色の箱）
  else if (t === '1') eatCells.push([x, y]);   // イートイン：見た目は js/rooms.js（カウンター席、手洗い、自販機）
  else if (t === '2') add(heightOf(x, y, 1.0), 0xd8d4c8);   // 薬品レジの台（上のレジと看板は js/rooms.js）
  else if (t === '3') { /* アテンダントの台（見た目は js/registers.js） */ }
  else if (t === 'X') { const m = new THREE.Mesh(unit, stripe); m.scale.set(0.98, 1.0, 0.5); m.position.set(x + .5, .5, y + .5); scene.add(m); }
  else if (t === 'N') { const m = new THREE.Mesh(unit, stripe); const vert = (tileAt(x, y - 1) === 'N' || tileAt(x, y + 1) === 'N') && tileAt(x - 1, y) !== 'N' && tileAt(x + 1, y) !== 'N'; m.scale.set(vert ? 0.1 : 1, 0.25, vert ? 1 : 0.1); m.position.set(x + .5, 1.0, y + .5); scene.add(m); tapeMeshes[x + ',' + y] = m; }
  else if (t === 'P' || t === 'D') {
    // 従業員用の出入口（トイレ以外の通れるドア）はスイングドア
    const toilet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(x + dx, y + dy) === 'T');
    if (t === 'P' && toilet) slideCells.push([x, y, blk]);          // トイレは引き戸
    else if (t === 'P' && !blk) swingCells.push([x, y, false]);
    add(0.7, t === 'P' ? 0x6b4a2a : 0x4d525c, { yo: 2.3, w: 1, d: 1 });
  }
  else if (t === 'L' || t === 'W') add(0.7, 0x4d525c, { yo: 2.3, w: 1, d: 1 });   // W：風除室の内側の自動ドア（上の壁だけ。扉は js/doors.js）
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

// ---------- カート置き場（Z）：入れ子に並んだショッピングカート（2026-12-19、まろ）。縦に続けば縦の列、横なら横の列 ----------
{
  const metal = new THREE.MeshLambertMaterial({ color: 0xb8bcc4 }), basket = new THREE.MeshLambertMaterial({ color: 0x3a3d44 });
  const grip = new THREE.MeshLambertMaterial({ color: 0x1b1b1e }), wheel = new THREE.MeshLambertMaterial({ color: 0x2a2a2a });
  const parts = [];   // [mat, w, h, d, x, y, z]（カート1台、ローカル：+z が持ち手の向き）
  parts.push([basket, 0.5, 0.3, 0.56, 0, 0.82, 0]);                       // かご
  for (const s of [-1, 1]) parts.push([metal, 0.03, 0.03, 0.6, s * 0.26, 0.98, 0], [metal, 0.03, 0.75, 0.03, s * 0.24, 0.6, 0.3], [metal, 0.03, 0.03, 0.62, s * 0.22, 0.14, 0]);
  parts.push([metal, 0.54, 0.03, 0.03, 0, 0.98, 0.3], [metal, 0.54, 0.03, 0.03, 0, 0.98, -0.3], [grip, 0.5, 0.05, 0.05, 0, 1.02, 0.36]);   // ふちと持ち手
  parts.push([metal, 0.42, 0.02, 0.5, 0, 0.3, 0.02]);                     // 下の台
  for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) parts.push([wheel, 0.05, 0.09, 0.09, a * 0.2, 0.05, c * 0.25]);
  const counts = new Map(); parts.forEach(q => counts.set(q[0], (counts.get(q[0]) || 0) + 1));
  const isCart = (x, y) => tileAt(x, y) === 'Z';
  const carts = [];
  for (const [x, y] of cartCells) {
    const alongZ = isCart(x, y - 1) || isCart(x, y + 1) || !(isCart(x - 1, y) || isCart(x + 1, y));
    for (let i = 0; i < 3; i++) {
      const o = -0.33 + i * 0.33;
      carts.push(alongZ ? [x + .5, y + .5 + o, 0] : [x + .5 + o, y + .5, Math.PI / 2]);
    }
  }
  const meshes = new Map(); for (const [mat, n] of counts) { const im = new THREE.InstancedMesh(unit, mat, n * carts.length); im.count = 0; meshes.set(mat, im); scene.add(im); }
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const [cx, cz, ry] of carts) {
    q.setFromEuler(e.set(0, ry, 0));
    for (const [mat, w, h, d, px, py, pz] of parts) {
      v.set(px, py, pz).applyQuaternion(q).add(new THREE.Vector3(cx, 0, cz)); sc.set(w, h, d);
      const im = meshes.get(mat); mm.compose(v, q, sc); im.setMatrixAt(im.count++, mm);
    }
  }
}

// ---------- 売り場とバックヤードの境目（壁のないところ） ----------
// 裏が冷蔵庫（C）などは薄い壁。裏がバックヤードの床（B）は、腰壁＋ガラス窓にして、向こうに水産の加工場（キッチン）を見せる（2026-12-19、まろ）
{
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xc9ccd3 }), band = new THREE.MeshLambertMaterial({ color: 0x3f6b73 });
  const glass = new THREE.MeshLambertMaterial({ color: 0xcfe6ee, transparent: true, opacity: 0.18, depthWrite: false });
  const steel = new THREE.MeshLambertMaterial({ color: 0xb8bec6 }), dsteel = new THREE.MeshLambertMaterial({ color: 0x7c838c });
  const board = new THREE.MeshLambertMaterial({ color: 0xf2efe6 }), white = new THREE.MeshLambertMaterial({ color: 0xf4f6f8 });
  const fishM = [0x8fa3b8, 0xc0c8d0, 0xd8614a, 0x6f8598].map(c => new THREE.MeshLambertMaterial({ color: c }));
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); scene.add(m); return m; };
  const T = 0.1, SILL = 1.0, TOP = 2.4;
  const kitchen = [];
  for (const [x, y, dx, dy, win] of seams) {
    const cx = x + .5 + dx * (0.5 + T / 2), cz = y + .5 + dy * (0.5 + T / 2);   // 境目のすぐ向こう側
    const w = dx ? T : 1.0, d = dx ? 1.0 : T;
    if (!win) { box(w, H, d, wallMat, cx, H / 2, cz); continue; }
    box(w, SILL, d, band, cx, SILL / 2, cz);                    // 腰壁
    box(w, H - TOP, d, wallMat, cx, (H + TOP) / 2, cz);         // 窓の上の壁
    box(dx ? 0.02 : 1.0, TOP - SILL, dx ? 1.0 : 0.02, glass, cx, (SILL + TOP) / 2, cz);   // ガラス
    box(dx ? 0.06 : 0.04, TOP - SILL, dx ? 0.04 : 0.06, dsteel, cx - (dy ? 0.5 : 0), (SILL + TOP) / 2, cz - (dx ? 0.5 : 0));   // 窓の桟
    kitchen.push([x + dx, y + dy, dx, dy]);
  }
  // キッチン（窓のすぐ向こうのマス）：ステンレスの作業台、まな板と魚、ところどころにシンク。上に白い蛍光灯
  kitchen.forEach(([x, y, dx, dy], i) => {
    const cx = x + .5, cz = y + .5;
    box(0.96, 0.06, 0.96, steel, cx, 0.88, cz); box(0.9, 0.04, 0.9, dsteel, cx, 0.25, cz);
    for (const [ox, oz] of [[-.42, -.42], [.42, -.42], [-.42, .42], [.42, .42]]) box(0.04, 0.88, 0.04, dsteel, cx + ox, 0.44, cz + oz);
    if (i % 3 === 2) { box(0.6, 0.18, 0.6, dsteel, cx, 0.82, cz); box(0.04, 0.3, 0.04, steel, cx, 1.05, cz + 0.25); }   // シンク
    else {
      box(0.5, 0.03, 0.35, board, cx, 0.93, cz);
      const f = box(0.34, 0.07, 0.11, fishM[i % 4], cx + (i % 2 ? .05 : -.05), 0.98, cz); f.rotation.y = (i % 5 - 2) * 0.2;
      if (i % 2) box(0.12, 0.05, 0.08, fishM[(i + 1) % 4], cx + 0.28, 0.96, cz - 0.08);
    }
    if (i % 2 === 0) { box(0.9, 0.04, 0.14, white, cx, H - 0.05, cz); }
  });
  if (kitchen.length) {   // 夜でも作業灯だけ点いている（売り場から中が見える）
    const xs = kitchen.map(k => k[0]), ys = kitchen.map(k => k[1]);
    const lx = (Math.min(...xs) + Math.max(...xs) + 1) / 2, lz = (Math.min(...ys) + Math.max(...ys) + 1) / 2;
    const pl = new THREE.PointLight(0xe8f4ff, 1.4, 9, 1.6); pl.position.set(lx, 2.6, lz); scene.add(pl);
  }
}

export { tapeMeshes, eatCells, unit, stripe, wallCells, shelfCells, bakeryCells, regCells, deskCells, sackerCells, swingCells, slideCells };
