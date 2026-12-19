// バックヤードの作り込み（2026-12-18、まろが見て回った感想から）
// - ベーカリーの裏（左の縦の通路）はパンのキッチン：オーブン、作業台、パンの台車、粉袋（通れない置き物は map.js の DECO）
// - 通路の壁ぞいに積んだ段ボール（崩れるのはここだけ。js/rooms.js）
// - 搬入口の壁の一番左に通用口（開かない飾り）
// - 事務所の横（上の壁の、テープとバリケードの奥）：入れない飾りの部屋。テープの奥は女子更衣室、
//   バリケードの奥は短い通路で、左に倉庫（手前）と食堂（奥）、右に休憩室（手前）と男子更衣室（奥）
//   テープの奥の女子更衣室は、中を見せずにテープで封鎖された扉だけ
// - 上の通路の北の壁、一番右のバックヤードの扉（x63）の向かいに、従業員用トイレ（男子・女子）の扉。入れない飾り
// - 封鎖されたトイレの引き戸が少し開いていて、ときどき、すきまから誰かが覗く（演出だけ）
import * as THREE from '../vendor/three.module.js';
import { W, H, tileAt, DECO, deco, EXITS } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { slideDoors } from './doors.js';
import { tapeMeshes } from './store.js';
import { tone } from './sound.js';

const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const unit = new THREE.BoxGeometry(1, 1, 1);
const add = (w, h, d, mat, x, y, z, parent = scene) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m); return m; };
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; }
const plate = (text, w = 0.5, bg = '#e8e4d0', fg = '#222') => new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.28), new THREE.MeshBasicMaterial({ map: canvasTex(100, 28, g => { g.fillStyle = bg; g.fillRect(0, 0, 100, 28); g.fillStyle = fg; let fs = 15; g.font = 'bold ' + fs + 'px sans-serif'; const mw = g.measureText(text).width; if (mw > 92) { fs = Math.floor(fs * 92 / mw); g.font = 'bold ' + fs + 'px sans-serif'; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 50, 15); }) }));
// 壁から外へ向く向き（壁のないほう）
const outDir = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => tileAt(x - dx, y - dy) === '#' && tileAt(x + dx, y + dy) === 'B') || [1, 0];
const steel = lam(0xb8bcc2), dsteel = lam(0x7d838c), dark = lam(0x1c1d20);

// ---------- パンのキッチン ----------
{
  const glow = lam(0x8a4a1a, { emissive: 0x3a1a04 }), wood = lam(0xc8a878), dough = lam(0xf0e2c0), bread = lam(0xc0803a), sack = lam(0xe8e0cc);
  for (const [x, y] of DECO.oven.filter(([x, y]) => deco.has(x + ',' + y))) {   // オーブン：ステンレスの箱に、ガラス窓（中がぼんやり赤い）が2段
    const [ox, oy] = outDir(x, y), cx = x + .5 - ox * 0.05, cz = y + .5 - oy * 0.05;
    add(ox ? 0.85 : 0.95, 1.9, ox ? 0.95 : 0.85, steel, cx, 0.95, cz);
    for (const h of [0.75, 1.4]) { add(ox ? 0.02 : 0.7, 0.4, ox ? 0.7 : 0.02, glow, cx + ox * 0.43, h, cz + oy * 0.43); add(ox ? 0.04 : 0.75, 0.05, ox ? 0.75 : 0.04, dsteel, cx + ox * 0.45, h + 0.25, cz + oy * 0.45); }
    add(ox ? 0.04 : 0.5, 0.18, ox ? 0.5 : 0.04, dark, cx + ox * 0.44, 1.78, cz + oy * 0.44);   // 操作盤
  }
  for (const [x, y] of DECO.table.filter(([x, y]) => deco.has(x + ',' + y))) {  // 作業台：ステンレスの台に、生地と天板
    add(0.8, 0.05, 0.95, steel, x + .5, 0.9, y + .5); add(0.75, 0.03, 0.9, dsteel, x + .5, 0.3, y + .5);
    for (const [dx, dz] of [[-.35, -.42], [.35, -.42], [-.35, .42], [.35, .42]]) add(0.04, 0.9, 0.04, dsteel, x + .5 + dx, 0.45, y + .5 + dz);
    for (let i = 0; i < 3; i++) add(0.16, 0.07, 0.16, dough, x + .3 + (i % 2) * 0.3, 0.96, y + .25 + i * 0.25);
    add(0.5, 0.02, 0.4, lam(0x6a6e75), x + .55, 0.935, y + .65);
  }
  for (const [x, y] of DECO.rack.filter(([x, y]) => deco.has(x + ',' + y))) {   // パンの台車：天板を何段も差した背の高いラック
    add(0.04, 1.8, 0.04, steel, x + .2, 0.9, y + .15); add(0.04, 1.8, 0.04, steel, x + .8, 0.9, y + .15); add(0.04, 1.8, 0.04, steel, x + .2, 0.9, y + .85); add(0.04, 1.8, 0.04, steel, x + .8, 0.9, y + .85);
    for (let k = 0; k < 7; k++) { const h = 0.25 + k * 0.22; add(0.6, 0.02, 0.7, dsteel, x + .5, h, y + .5); if ((x + y + k) % 3) for (let i = 0; i < 3; i++) add(0.12, 0.07, 0.15, bread, x + .32 + i * 0.18, h + 0.05, y + .5 + ((k + i) % 2 ? .15 : -.15)); }
  }
  for (const [x, y] of DECO.flour.filter(([x, y]) => deco.has(x + ',' + y))) {  // 粉袋
    for (let i = 0; i < 5; i++) { const m = add(0.55, 0.22, 0.38, sack, x + .5 + (i % 2 ? .1 : -.08), 0.11 + Math.floor(i / 2) * 0.22, y + .5 + (i % 2 ? .1 : -.1)); m.rotation.y = i * 0.4; }
    const pl = plate('小麦粉', 0.4); pl.position.set(x + .5, 0.75, y + .95); scene.add(pl);
  }
  // キッチンの入口（ベーカリーの裏の扉の上）に「パン工房」の札
  const pl = plate('パン工房', 0.6, '#c8902c', '#fff'); pl.position.set(2.5, 2.45, 18.02); pl.rotation.y = Math.PI; scene.add(pl);
}

// ---------- 壁ぞいに積んだ段ボール ----------
const stackMeshes = {};
{
  const card = [lam(0x9c7a50), lam(0x8a6a44), lam(0xb08a5a)], tape = lam(0xc8b080);
  for (const [x, y] of DECO.boxes.filter(([x, y]) => deco.has(x + ',' + y))) {
    const g = new THREE.Group(); scene.add(g); stackMeshes[x + ',' + y] = g;
    let h = 0;
    for (let i = 0; i < 4; i++) {
      const s = 0.55 + ((x * 7 + y * 3 + i * 5) % 4) * 0.08, ox = (((x + i) % 3) - 1) * 0.08, oz = (((y + i * 2) % 3) - 1) * 0.08;
      const m = add(s + 0.1, s * 0.75, s, card[(x + i) % 3], x + .5 + ox, h + s * 0.375, y + .5 + oz, g); m.rotation.y = ((x + y + i) % 5 - 2) * 0.06;
      add(s + 0.11, 0.02, 0.1, tape, x + .5 + ox, h + s * 0.75, y + .5 + oz, g);
      h += s * 0.75; if (h > 1.8) break;
    }
  }
}
function hideStack(x, y) { const g = stackMeshes[x + ',' + y]; if (g) g.visible = false; }
function resetStacks() { for (const g of Object.values(stackMeshes)) g.visible = true; }

// ---------- 搬入口の左の通用口（開かない飾り） ----------
if (EXITS.dock) {
  const e = EXITS.dock, xs = e.cells.map(c => c[0]), y = e.cells[0][1], yi = y + (e.inZ < 0 ? 1 : -1);
  let x = Math.min(...xs) - 1; while (tileAt(x - 1, yi) === 'B' && tileAt(x - 1, y) === '#') x--;   // 搬入口の壁の、バックヤードの一番左
  const z = e.inZ < 0 ? y : y + 1, n = e.inZ;   // 壁のバックヤード側の面と、その向き
  if (tileAt(x, y) === '#') {
    add(0.98, 2.15, 0.06, lam(0x5d6470), x + .5, 1.075, z + n * 0.03);           // 枠
    add(0.86, 2.05, 0.06, lam(0x8a919c), x + .5, 1.025, z + n * 0.06);           // 鉄の扉
    add(0.22, 0.3, 0.02, lam(0x223040), x + .5, 1.55, z + n * 0.1);              // 小窓
    add(0.05, 0.05, 0.16, lam(0xc0c4ca), x + .5 + 0.33, 1.0, z + n * 0.12);      // ノブ
    const pl = plate('通用口', 0.45); pl.position.set(x + .5, 2.3, z + n * 0.02); pl.rotation.y = n < 0 ? Math.PI : 0; scene.add(pl);
  }
}

// 食堂の扉：のしのしさま（js/nosi.js）が、ここから出てくる
const shokudo = { x: 0, z: 0, side: -1, mesh: null };
// ---------- 事務所の横：入れない飾りの部屋（上の壁のテープとバリケードの奥。地図の外側に作る） ----------
{
  const wallM = lam(0xbfc2c8), floorM = lam(0x3c3a44), ceilM = lam(0x1b1d24), doorM = lam(0x8a7a62), locker = lam(0x8f9aa8);
  const room = (x0, x1, z0, z1) => {   // 床、天井、壁（z1 側＝店側は開けたまま）
    add(x1 - x0, 0.02, z1 - z0, floorM, (x0 + x1) / 2, 0.01, (z0 + z1) / 2); add(x1 - x0, 0.02, z1 - z0, ceilM, (x0 + x1) / 2, H, (z0 + z1) / 2);
    add(x1 - x0, H, 0.2, wallM, (x0 + x1) / 2, H / 2, z0 - 0.1); add(0.2, H, z1 - z0, wallM, x0 - 0.1, H / 2, (z0 + z1) / 2); add(0.2, H, z1 - z0, wallM, x1 + 0.1, H / 2, (z0 + z1) / 2);
  };
  const door = (x, z, side, label) => {   // 通路の壁の扉（side：-1＝左の壁、1＝右の壁。扉は通路へ向く）
    const m = add(0.06, 2.05, 0.9, doorM, x - side * 0.03, 1.025, z); if (label === '食堂') Object.assign(shokudo, { x, z, side, mesh: m }); add(0.1, 0.05, 0.05, lam(0xc0c4ca), x - side * 0.08, 1.0, z - 0.3);
    const pl = plate(label, 0.5); pl.position.set(x - side * 0.02, 2.25, z); pl.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(pl);
  };
  // テープの奥（46・47列）：女子更衣室。中は見せず、テープで封鎖された扉だけ置く
  const tx = [], bx = [];
  for (let x = 0; x < W; x++) { if (tileAt(x, 0) === 'N') tx.push(x); if (tileAt(x, 0) === 'X') bx.push(x); }
  if (tx.length) {
    const x0 = Math.min(...tx), x1 = Math.max(...tx) + 1;
    add(x1 - x0, H, 1, wallM, (x0 + x1) / 2, H / 2, 0.5);   // 穴をふさぐ壁
    for (let x = x0; x < x1; x++) {                          // 扉（1マスにつき1枚）、ノブ、小窓
      add(0.9, 2.05, 0.06, doorM, x + .5, 1.025, 1.03); add(0.05, 0.05, 0.1, lam(0xc0c4ca), x + .5 + (x === x0 ? 0.33 : -0.33), 1.0, 1.1);
    }
    for (const x of tx) if (tapeMeshes[x + ',0']) tapeMeshes[x + ',0'].position.z = 1.12;   // テープは扉の手前へ
    const pl = plate('女子更衣室', 0.7, '#c84a6a', '#fff'); pl.position.set((x0 + x1) / 2, 2.45, 1.02); scene.add(pl);
  }
  // バリケードの奥（50〜52列）：短い通路。左に倉庫（手前）と食堂（奥）、右に部屋（手前）と男子更衣室（奥）。扉は閉まっている
  if (bx.length) {
    const x0 = Math.min(...bx), x1 = Math.max(...bx) + 1;
    room(x0, x1, -7, 0);
    door(x0, -1.8, -1, '倉庫'); door(x1, -1.8, 1, '休憩室');
    door(x0, -5.0, -1, '食堂'); door(x1, -5.0, 1, '男子更衣室');
    const pl = plate('関係者以外立入禁止', 0.9, '#c8302c', '#fff'); pl.position.set((x0 + x1) / 2, 2.45, 1.02); scene.add(pl);
  }
}

// ---------- 従業員用トイレ（男子・女子）：上の通路の北の壁、一番右のバックヤードの扉（x63）の向かい。入れない飾りの扉 ----------
{
  const wc = (x, label, bg) => {
    add(0.9, 2.05, 0.06, lam(0x7a8088), x, 1.025, 1.03); add(0.05, 0.05, 0.1, lam(0xc0c4ca), x + 0.33, 1.0, 1.1);
    add(0.2, 0.3, 0.02, lam(0x223040), x, 1.55, 1.07);                       // 小窓
    const pl = plate(label, 0.8, bg, '#fff'); pl.position.set(x, 2.3, 1.02); scene.add(pl);
  };
  wc(62.2, '従業員用 男子トイレ', '#2a5ea8'); wc(64.8, '従業員用 女子トイレ', '#c84a6a');
}

// ---------- 封鎖されたトイレ：引き戸が少し開いていて、ときどき、すきまから誰かが覗く ----------
const PEEK = { d: null, face: null, a: 0, show: 0, cool: 10 };
{
  const d = slideDoors.find(q => q.shut);
  if (d) {
    d.panel.position.x = d.pull * 0.2;   // 少し開いている（開く向きへ0.2m）
    const tex = canvasTex(12, 20, g => {
      g.fillStyle = '#0b0b0d'; g.fillRect(0, 0, 12, 20);                   // 長い黒髪
      g.fillStyle = '#cfc8bc'; g.fillRect(3, 5, 7, 9);                     // 青白い顔
      g.fillStyle = '#0b0b0d'; g.fillRect(3, 5, 3, 9); g.fillRect(3, 4, 7, 2);   // 前髪で半分かくれる
      g.fillStyle = '#140606'; g.fillRect(7, 8, 2, 2); g.fillStyle = '#e8e0d0'; g.fillRect(7, 8, 1, 1);   // 目
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.27), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    face.visible = false; d.panel.parent.add(face);
    PEEK.d = d; PEEK.face = face;
  }
}
// 遠くから扉のほうを見ているときに、ときどき顔が出る。近づくと、すっと引っこむ
function updatePeek(dt) {
  const k = PEEK; if (!k.face) return;
  const d = Math.hypot(p.x - k.d.cx, p.z - k.d.cz);
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), looking = d > 0.01 && ((k.d.cx - p.x) * fx + (k.d.cz - p.z) * fz) / d > 0.75;
  k.cool -= dt;
  if (k.show <= 0 && k.cool <= 0 && G.state === 'play' && d > 3 && d < 10 && looking) { k.cool = 25 + Math.random() * 20; if (Math.random() < 0.5) { k.show = 3 + Math.random() * 2; tone({ freq: 110, type: 'sawtooth', dur: 0.6, vol: 0.025, slide: 0.8 }); } }
  if (k.show > 0) { k.show -= dt; if (d < 2.8) k.show = Math.min(k.show, 0.25); }
  const want = k.show > 0 ? 1 : 0; k.a += (want - k.a) * Math.min(1, dt * (want ? 2 : 10));
  // 戸のすきま（開いたほうと反対のはし）から、横に少しだけ出てくる。部屋の中側（ローカル -z）
  k.face.position.set(-k.d.pull * (0.26 + 0.12 * k.a), 1.45, -0.04);
  k.face.visible = k.a > 0.03;
}

export { hideStack, resetStacks, updatePeek, PEEK as peekFace, shokudo };
