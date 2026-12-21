// 場所のギミック（2026-12-18 まろと決めた。数値は案のまま「おすすめでいい」）
// 事務所：防犯カメラのモニター（店内の怪異が5秒ミニマップに出る。1回）、店内放送（店内の怪異が10秒、選んだ売り場へ集まる。1回）、
//         引き出しを開けると電話が鳴る（出ると声だけ。出なくても10秒で切れる。演出）
// バックヤード：ブレーカー（上げると60秒明るい。その間カサカサさんは出てこない。1回）、
//               冷蔵庫（ウォークイン）は怪異が入ってこない避難所。ただし中に20秒いるごとに体力-1、
//               段ボールが崩れる（1回の挑戦で1回、通路が30秒ふさがる）
// トイレ：個室に隠れる（1回の挑戦で2回、1回あたり最長15秒。追っていた怪異は見失って離れる。隠れている間にノックされる）、
//         鏡（前に立つと3回に1回くらい、後ろに何か映る。演出）、封鎖された上のトイレ（近くを通るとたまにノックと水の音。演出）
// 薬局の鍵・薬・薬品レジは js/keys.js と js/shop.js
import * as THREE from '../vendor/three.module.js';
import { OFFICE, $, W, D, H, tileAt, isSolid, regionAt, BACK, STORE, blocked, rubble, TAPE, lockedCells, DECO, deco, EXITS, openCells } from './map.js';
import { doors as doorList } from './doorguard.js';
import { hideStack, resetStacks, updatePeek } from './backstage.js';
import { scene, camera } from './scene.js';
import { G, p, mon } from './state.js';
import { toast, hurt, catCells, CAT_NAME } from './shop.js';
import { spatial, burst, tone, thud } from './sound.js';
import { say } from './voice.js';
import { GIVEUP_SEC, setLure } from './grid.js';
import { resetPath } from './monster.js';
import { kasas } from './kasa.js';
import { guru } from './guru.js';
import { doro } from './doro.js';
import { byun } from './byun.js';
import { neji } from './neji.js';
import { okai } from './okai.js';
import { hiso } from './hiso.js';
import { nico } from './nico.js';
import { yuka } from './yuka.js';
import { tapeMeshes, eatCells } from './store.js';
import { potsu } from './potsu.js';
import { shan } from './shan.js';
import { peta } from './peta.js';

// ---------- 数値（案） ----------
const CAM_SEC = 5, CAM_GHOST_P = 1 / 3;              // 防犯カメラ：怪異が見える秒数、映像の後ろに誰かいる確率
const CALL_SEC = 10;                                 // 店内放送：怪異が集まる秒数
const PHONE_SEC = 10, PHONE_DELAY = 1.5;             // 電話：鳴っている秒数、引き出しを開けてから鳴るまで
const BREAKER_SEC = 60;                              // ブレーカー：明るい秒数
const COLD_SEC = 20;                                 // 冷蔵庫：この秒数ごとに体力-1
const BOX_SEC = 30, BOX_AFTER = 15, BOX_RATE = 0.5;  // 段ボール：ふさがる秒数、バックヤードにいてから起きうるまでの秒数、積んだ所の前を通るときの1秒あたりの起きやすさ（忍び足なら崩れない）
const STALL_USES = 2, STALL_SEC = 15;                // 個室：回数、最長の秒数
const SHUTTER_HOLD = 8, SHUTTER_NOISE = 16;         // 搬入口のシャッター：長押しで上がりきるまでの秒数、上げる音が届く距離（m。怪異が10秒集まる）
const MIRROR_P = 1 / 3;                              // 鏡：後ろに映る確率
const KNOCK_R = 5;                                   // 封鎖トイレ：音が聞こえる距離（m）

// ---------- 場所 ----------
const inOffice = (x, z) => x >= OFFICE.x0 && x < OFFICE.x1 + 1 && z >= OFFICE.y0 && z < OFFICE.y1 + 1;
// 防犯カメラ：事務所に入って扉から見て右奥（南東の角、南の壁ぞい）。店内放送：北の壁
const MONITOR = { x: OFFICE.x1 + 0.4, z: OFFICE.y1 + 1, nx: 0, nz: -1 }, MIC = { x: OFFICE.x1 - 0.1, z: OFFICE.y0, nx: 0, nz: 1 };
let DESK = { x: OFFICE.x1 + 0.5, z: 4.5 };
for (let y = OFFICE.y0; y <= OFFICE.y1; y++) for (let x = OFFICE.x0; x <= OFFICE.x1; x++) if (tileAt(x, y) === 'S') DESK = { x: x + .5, z: y + .5 };
// ブレーカー：バックヤードの左の通路の壁（壁に面した床のマス）
// ブレーカー：パンのキッチンを抜けた先の、上の通路の北の壁（まろの指定で、キッチンから移した）
const BREAKER = (() => { for (const x of [6, 7, 5, 8]) if (tileAt(x, 1) === 'B' && tileAt(x, 0) === '#') return { x: x + .5, z: 1.0 }; return null; })();
// トイレ：開いている部屋と、封鎖された部屋（引き戸から T の床をたどる）
const toilets = [];
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  if (tileAt(x, y) !== 'P') continue;
  const t0 = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).find(([a, b]) => tileAt(a, b) === 'T'); if (!t0) continue;
  const cells = new Set([t0.join(',')]), q = [t0];
  while (q.length) { const [a, b] = q.shift(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (a + dx) + ',' + (b + dy); if (!cells.has(k) && tileAt(a + dx, b + dy) === 'T') { cells.add(k); q.push([a + dx, b + dy]); } } }
  toilets.push({ door: [x, y], sealed: blocked.has(x + ',' + y), cells });
}
const openWC = toilets.find(t => !t.sealed), sealedWC = toilets.find(t => t.sealed);
const inWC = (x, z) => openWC && openWC.cells.has(Math.floor(x) + ',' + Math.floor(z));
// 鏡：開いているトイレの、引き戸と反対側の壁（壁に面した T のマスの並びの真ん中）
const MIRROR = (() => {
  if (!openWC) return null;
  const c = [...openWC.cells].map(k => k.split(',').map(Number));
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const row = c.filter(([x, y]) => tileAt(x + dx, y + dy) === '#'); if (row.length < 2 || row.some(([x, y]) => x + dx === openWC.door[0] && y + dy === openWC.door[1])) continue;
    const cx = row.reduce((s, q) => s + q[0] + .5, 0) / row.length, cz = row.reduce((s, q) => s + q[1] + .5, 0) / row.length;
    return { x: cx + dx * 0.49, z: cz + dz0(dy), nx: -dx, nz: -dy };
  }
  return null;
  function dz0(dy) { return dy * 0.49; }
})();
// 搬入口のシャッターの開閉ボタン：シャッターの右の壁（バックヤード側）
const SHUTTER_BTN = (() => { const e = EXITS.dock; if (!e) return null; const xs = e.cells.map(c => c[0]), y = e.cells[0][1], x = Math.max(...xs) + 1;
  return { x: x + .5, z: y - e.inZ * 0 + (e.inZ < 0 ? 0 : 1), nz: e.inZ, front: { x: x + .5, z: y + .5 + e.inZ * 0.9 } }; })();
const SEALED = sealedWC ? { x: sealedWC.door[0] + .5, z: sealedWC.door[1] + .5 } : null;

// ---------- 見た目 ----------
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const unit = new THREE.BoxGeometry(1, 1, 1);
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function box(parent, w, h, d, mat, x, y, z) { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m); return m; }
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; }
// 壁に向いた板（nx, nz は壁から外へ向く向き）
function onWall(obj, x, z, nx, nz) { obj.position.set(x, obj.position.y, z); obj.rotation.y = Math.atan2(nx, nz); scene.add(obj); return obj; }
// 防犯カメラの見張り台：事務所に入って、扉から見て右奥（まろの指定）。台の上にモニター4つ（2段×2）、ふだんは砂あらし、見ている間は店内の映像
const monitor = new THREE.Group();
box(monitor, 1.0, 0.75, 0.5, lam(0x9a9a92), 0, 0.375, 0.25);         // 台
box(monitor, 1.0, 0.04, 0.5, lam(0x6b6e74), 0, 0.77, 0.25);
const scrCanvas = document.createElement('canvas'); scrCanvas.width = 48; scrCanvas.height = 36;
const scrTex = new THREE.CanvasTexture(scrCanvas); scrTex.magFilter = scrTex.minFilter = THREE.NearestFilter; scrTex.colorSpace = THREE.SRGBColorSpace;
for (const [sx, sy] of [[-0.23, 1.0], [0.23, 1.0], [-0.23, 1.38], [0.23, 1.38]]) {
  box(monitor, 0.42, 0.34, 0.34, lam(0x2a2c30), sx, sy, 0.2);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.27), new THREE.MeshBasicMaterial({ map: scrTex }));
  m.position.set(sx, sy, 0.375); m.rotation.y = 0; monitor.add(m);
  if (Math.abs(sx + 0.23) < 0.01 && sy > 1.2) m.material = new THREE.MeshBasicMaterial({ map: scrTex, color: 0xbfd0bf });
}
box(monitor, 0.3, 0.03, 0.12, lam(0x1c1c1e), 0.2, 0.8, 0.42);        // 操作盤
monitor.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), new THREE.MeshBasicMaterial({ map: canvasTex(100, 24, g => { g.fillStyle = '#e8e4d0'; g.fillRect(0, 0, 100, 24); g.fillStyle = '#b22'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('防犯カメラ', 50, 13); }) })), 0, 1.75, 0.03));
onWall(monitor, MONITOR.x, MONITOR.z, MONITOR.nx, MONITOR.nz);
function drawScreen(on) {
  const g = scrCanvas.getContext('2d'), img = g.createImageData(48, 36);
  for (let i = 0; i < 48 * 36; i++) { const v = on ? 40 + Math.random() * 50 : Math.random() * 120; img.data.set([v * 0.8, v, v * 0.85, 255], i * 4); }
  g.putImageData(img, 0, 0);
  if (on) { g.fillStyle = '#9aa39a'; g.fillRect(6, 8, 3, 22); g.fillRect(18, 8, 3, 22); g.fillRect(30, 8, 3, 22); g.fillStyle = '#d33'; g.fillRect(2, 2, 2, 2); }
  scrTex.needsUpdate = true;
}
drawScreen(false);
// 事務所の作り込み：灰色のロッカーと書類棚、書類の山、段ボール、壁の操作盤と貼り紙、椅子
{
  const grey = lam(0xb9b8ae), dgrey = lam(0x8d8c84), paper = lam(0xf0eee6), card = lam(0x9c7a50);
  const add = (w, h, d, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  const X0 = OFFICE.x0, X1 = OFFICE.x1 + 1;
  // 西の壁ぞい（扉より北）：ロッカー2つ
  for (let i = 0; i < 2; i++) { add(0.45, 1.8, 0.5, grey, X0 + 0.23, 0.9, OFFICE.y0 + 0.3 + i * 0.52); add(0.01, 0.5, 0.02, dgrey, X0 + 0.46, 1.1, OFFICE.y0 + 0.45 + i * 0.52); }
  // 東の壁ぞい：書類棚（ファイルが並ぶ）
  add(0.4, 1.5, 0.9, grey, X1 - 0.2, 0.75, OFFICE.y0 + 1.9);
  for (let i = 0; i < 12; i++) add(0.25, 0.28, 0.05, [lam(0x3a5f9a), lam(0xd9622b), lam(0x4a8a4a), paper][i % 4], X1 - 0.36, 0.35 + Math.floor(i / 6) * 0.5, OFFICE.y0 + 1.55 + (i % 6) * 0.13);
  // 机（引き出しの机）の上：書類の山、ファイル、調味料の見本、パソコン
  add(0.3, 0.12, 0.22, paper, DESK.x - 0.15, 1.02, DESK.z + 0.25, 0.2); add(0.28, 0.2, 0.2, paper, DESK.x + 0.2, 1.06, DESK.z + 0.3, -0.3);
  add(0.06, 0.18, 0.06, lam(0xc8302c), DESK.x - 0.3, 1.05, DESK.z - 0.05); add(0.06, 0.22, 0.06, lam(0x5a3a1a), DESK.x - 0.22, 1.07, DESK.z - 0.1);
  add(0.36, 0.3, 0.06, lam(0x2a2c30), DESK.x + 0.25, 1.12, DESK.z - 0.3); add(0.3, 0.02, 0.12, dgrey, DESK.x + 0.15, 0.97, DESK.z - 0.12);
  // 椅子（机の前）
  add(0.42, 0.06, 0.42, lam(0x4a5a7a), DESK.x - 0.75, 0.48, DESK.z); add(0.06, 0.45, 0.42, lam(0x4a5a7a), DESK.x - 0.98, 0.75, DESK.z); add(0.05, 0.45, 0.05, dgrey, DESK.x - 0.75, 0.23, DESK.z);
  // 段ボール（西の壁ぞいに積んである）
  for (const [x, y, z, s] of [[X0 + 0.3, 0.2, OFFICE.y1 + 0.55, 0.4], [X0 + 0.3, 0.58, OFFICE.y1 + 0.5, 0.36], [X0 + 0.75, 0.18, OFFICE.y1 + 0.7, 0.36]]) add(s, s, s, card, x, y, z, Math.random() * 0.4);
  // 壁の操作盤（放送設備・火災報知器）と貼り紙
  add(0.5, 0.35, 0.08, lam(0xdcdcd4), X0 + 1.5, 2.0, OFFICE.y0 + 0.04); add(0.1, 0.1, 0.02, lam(0xc8302c, { emissive: 0x440000 }), X0 + 1.4, 2.0, OFFICE.y0 + 0.09);
  const notes = ['シフト表', '売上目標', '発注締切', '防犯'];
  notes.forEach((t, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.42), new THREE.MeshBasicMaterial({ map: canvasTex(40, 52, g => { g.fillStyle = i % 2 ? '#f4f0dc' : '#fffbe8'; g.fillRect(0, 0, 40, 52); g.fillStyle = '#333'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText(t, 20, 10); g.fillStyle = '#999'; for (let r = 0; r < 6; r++) g.fillRect(5, 16 + r * 6, 30, 1); }) })); m.position.set(X1 - 0.01, 1.6 + (i % 2) * 0.1, OFFICE.y0 + 3.3 + i * 0.4); m.rotation.y = -Math.PI / 2; scene.add(m); });
}
// 店内放送のマイク：壁の操作盤とマイク
const mic = new THREE.Group();
box(mic, 0.5, 0.6, 0.08, lam(0xcfd2d6), 0, 1.35, 0.04);
box(mic, 0.36, 0.08, 0.02, lam(0x3a7a4a, { emissive: 0x0c2a12 }), 0, 1.55, 0.09);
box(mic, 0.04, 0.25, 0.04, lam(0x222222), 0.12, 1.25, 0.18);
box(mic, 0.07, 0.1, 0.07, lam(0x111111), 0.12, 1.4, 0.2);
mic.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.12), new THREE.MeshBasicMaterial({ map: canvasTex(80, 24, g => { g.fillStyle = '#e8e4d0'; g.fillRect(0, 0, 80, 24); g.fillStyle = '#222'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('店内放送', 40, 13); }) })), 0, 1.75, 0.01));
onWall(mic, MIC.x, MIC.z, MIC.nx, MIC.nz);
// 電話：机の上の黒い電話
const phone = new THREE.Group();
box(phone, 0.22, 0.07, 0.18, lam(0x1a1a1c), 0, 0.985, 0);
const handset = box(phone, 0.22, 0.05, 0.06, lam(0x222226), 0, 1.04, -0.05);
const phoneLamp = box(phone, 0.03, 0.02, 0.03, new THREE.MeshBasicMaterial({ color: 0x331111 }), 0.08, 1.03, 0.06);
phone.position.set(DESK.x - 0.05, 0, DESK.z - 0.3); scene.add(phone);
// ブレーカー：灰色の箱とレバー
const breaker = new THREE.Group();
box(breaker, 0.45, 0.6, 0.12, lam(0x8a9099), 0, 1.4, 0.06);
const lever = box(breaker, 0.06, 0.18, 0.06, lam(0xc8302c), 0, 1.3, 0.15);
breaker.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.09), new THREE.MeshBasicMaterial({ map: canvasTex(64, 20, g => { g.fillStyle = '#f1d84a'; g.fillRect(0, 0, 64, 20); g.fillStyle = '#222'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('分電盤', 32, 11); }) })), 0, 1.62, 0.125));
if (BREAKER) onWall(breaker, BREAKER.x, BREAKER.z, 0, 1);
// トイレ：鏡、洗面台、便器
const mirrorTex = { plain: null, ghost: null };
{
  const base = (g, ghost) => {
    const gr = g.createLinearGradient(0, 0, 0, 48); gr.addColorStop(0, '#5d6878'); gr.addColorStop(1, '#2c333d'); g.fillStyle = gr; g.fillRect(0, 0, 64, 48);
    g.fillStyle = '#ffffff22'; g.fillRect(6, 4, 3, 40); g.fillRect(12, 4, 1, 40);   // 光の筋
    g.fillStyle = '#1c2128'; g.fillRect(40, 30, 24, 18); g.fillStyle = '#9aa3ad55'; g.fillRect(42, 6, 18, 22);   // 奥の個室の戸と灯り
    if (ghost) {   // 後ろに立っている：長い黒髪で顔が見えない、白い服
      g.fillStyle = '#0b0b0d'; g.fillRect(22, 10, 14, 30); g.fillRect(20, 14, 18, 22);
      g.fillStyle = '#d9d6cc'; g.fillRect(24, 36, 10, 12); g.fillStyle = '#c9c2b4'; g.fillRect(27, 24, 4, 3);
    }
    g.strokeStyle = '#9aa3ad'; g.lineWidth = 2; g.strokeRect(1, 1, 62, 46);
  };
  mirrorTex.plain = canvasTex(64, 48, g => base(g, false)); mirrorTex.ghost = canvasTex(64, 48, g => base(g, true));
}
const mirrorMat = new THREE.MeshBasicMaterial({ map: mirrorTex.plain });
if (MIRROR) {
  const m = new THREE.Group();
  m.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), mirrorMat), 0, 1.5, 0.01));
  box(m, 0.6, 0.12, 0.42, lam(0xeeeeea), 0, 0.82, 0.21);   // 洗面台
  box(m, 0.04, 0.12, 0.04, lam(0xb8bcc2), 0, 0.94, 0.06);  // 蛇口
  onWall(m, MIRROR.x, MIRROR.z, MIRROR.nx, MIRROR.nz);
  // 便器：鏡と同じ部屋の、引き戸から遠い角
  const cs = [...openWC.cells].map(k => k.split(',').map(Number)).sort((a, b) => Math.hypot(b[0] - openWC.door[0], b[1] - openWC.door[1]) - Math.hypot(a[0] - openWC.door[0], a[1] - openWC.door[1]));
  const [bx, by] = cs.find(([x, y]) => Math.abs(x + .5 - MIRROR.x) + Math.abs(y + .5 - MIRROR.z) > 0.8) || cs[0];
  const wc = new THREE.Group(); wc.position.set(bx + .5, 0, by + .5); scene.add(wc);
  const wall = [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([dx, dy]) => tileAt(bx + dx, by + dy) === '#') || [0, -1];
  wc.rotation.y = Math.atan2(-wall[0], -wall[1]);
  box(wc, 0.38, 0.4, 0.5, lam(0xf2f2ee), 0, 0.2, 0.05); box(wc, 0.42, 0.04, 0.52, lam(0xe2e2dc), 0, 0.42, 0.05); box(wc, 0.4, 0.4, 0.18, lam(0xf2f2ee), 0, 0.6, -0.27);
}
// 搬入口のシャッターの開閉ボタン（黄色い箱に、上・止・下の3つのボタン）
if (SHUTTER_BTN) {
  const g = new THREE.Group();
  box(g, 0.28, 0.42, 0.1, lam(0xd9b81f), 0, 1.3, 0.05);
  [[0xc8302c, 1.42], [0x222222, 1.3], [0x2a7a3a, 1.18]].forEach(([c, y]) => box(g, 0.1, 0.07, 0.04, lam(c), 0, y, 0.11));
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.12), new THREE.MeshBasicMaterial({ map: canvasTex(80, 24, q => { q.fillStyle = '#e8e4d0'; q.fillRect(0, 0, 80, 24); q.fillStyle = '#222'; q.font = 'bold 10px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('シャッター開閉', 40, 13); }) })), 0, 1.65, 0.01));
  onWall(g, SHUTTER_BTN.x, SHUTTER_BTN.z, 0, SHUTTER_BTN.nz);
}
// 薬品レジの看板（天井から吊るす）
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (tileAt(x, y) === '2') {
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTex(96, 32, g => { g.fillStyle = '#2f8f4e'; g.fillRect(0, 0, 96, 32); g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('薬 お会計', 48, 17); }) }));
  s.position.set(x + .5, 2.3, y + .5); scene.add(s);
  // 台の上のレジ（モニターとドロア）と、緑の帯
  const g = new THREE.Group(); g.position.set(x + .5, 0, y + .5); scene.add(g);
  box(g, 1.0, 0.12, 0.02, lam(0x2f8f4e), 0, 0.85, 0.5); box(g, 1.0, 0.12, 0.02, lam(0x2f8f4e), 0, 0.85, -0.5);
  box(g, 0.4, 0.12, 0.35, lam(0x2a2c30), 0, 1.06, 0); box(g, 0.32, 0.24, 0.04, lam(0x2a2c30), 0, 1.25, -0.1);
  box(g, 0.28, 0.18, 0.01, new THREE.MeshBasicMaterial({ color: 0x3a6a8a }), 0, 1.26, -0.075);
  box(g, 0.12, 0.08, 0.12, lam(0xe8e4d0), 0.3, 1.04, 0.2);   // 呼び鈴
}
// イートイン（地図の「1」、入らない飾り）：壁ぞいのカウンター席（木の天板、白い椅子）、手洗い、自販機（まろの希望）
if (eatCells.length) {
  const xs = eatCells.map(c => c[0]), ys = eatCells.map(c => c[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1;
  const wood = lam(0x6b3f26), metal = lam(0xb8bcc2), seat = lam(0xd9c09a);
  const add = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); scene.add(m); return m; };
  // カウンター：南の壁ぞい（左下のすみは自販機なので、その右から）
  const c0 = x0 + 1;
  add(x1 - c0 - 0.1, 0.05, 0.45, wood, (c0 + x1) / 2, 0.95, y1 - 0.25);
  for (const lx of [c0 + 0.2, (c0 + x1) / 2, x1 - 0.2]) add(0.05, 0.93, 0.05, metal, lx, 0.47, y1 - 0.2);
  for (let i = 0; i < 3; i++) { const cx = c0 + 0.5 + i * (x1 - c0 - 1) / 2; if (i < 2) add(0.02, 0.35, 0.4, lam(0xdfe6ea, { transparent: true, opacity: 0.5 }), cx + 0.5, 1.15, y1 - 0.25);
    add(0.38, 0.04, 0.36, seat, cx, 0.65, y1 - 0.75); add(0.38, 0.4, 0.04, seat, cx, 0.9, y1 - 0.95); for (const [ox, oz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) add(0.025, 0.63, 0.025, metal, cx + ox, 0.32, y1 - 0.75 + oz); }
  // 自販機：左下（南西）のすみ（まろの指定）。北を向く（赤い箱、明るい見本の窓、取り出し口）
  const vx = x0 + 0.45, vz = y1 - 0.4;
  add(0.85, 1.85, 0.7, lam(0xb8262c), vx, 0.925, vz);
  const vtex = canvasTex(40, 48, g => { g.fillStyle = '#e8eef2'; g.fillRect(0, 0, 40, 48); const cols = ['#c8302c', '#2a6fb0', '#e8a020', '#3a9a4a', '#ffffff', '#6a3a1a']; for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) { g.fillStyle = cols[(r * 2 + c) % 6]; g.fillRect(2 + c * 6.3, 4 + r * 15, 4, 9); g.fillStyle = '#3a8a3a'; g.fillRect(2 + c * 6.3, 14 + r * 15, 4, 2); } });
  const vm = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.85), new THREE.MeshBasicMaterial({ map: vtex })); vm.position.set(vx, 1.35, vz - 0.355); vm.rotation.y = Math.PI; scene.add(vm);
  add(0.5, 0.15, 0.04, lam(0x111111), vx, 0.3, vz - 0.36);
  const vl = new THREE.PointLight(0xdfeaff, 0.8, 3, 2); vl.position.set(vx, 1.4, vz - 0.7); scene.add(vl);
  // 手洗い：北東のすみ（白い洗面器、蛇口、鏡なし。せっけん）
  const hx = x1 - 0.35, hz = y0 + 0.3;
  add(0.5, 0.8, 0.4, lam(0xe8e8e2), hx, 0.4, hz); add(0.44, 0.06, 0.34, lam(0xffffff), hx, 0.83, hz);
  add(0.04, 0.2, 0.04, metal, hx, 0.95, hz - 0.12); add(0.04, 0.03, 0.12, metal, hx, 1.05, hz - 0.07); add(0.06, 0.12, 0.06, lam(0x7ad0a0), hx + 0.16, 0.92, hz - 0.1);
}
// 冷蔵庫（ウォークイン）の中の荷物：壁ぞいの金属のラックに段ボールとケース、行き止まりに積んだコンテナ
{
  const rack = lam(0x9aa3ad), cardM = lam(0x9c7a50), crate = [lam(0x2a6fb0), lam(0x3a9a4a), lam(0xc8a020)];
  const add = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(unit, mat); m.scale.set(w, h, d); m.position.set(x, y, z); scene.add(m); };
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== 'C') continue;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const t = tileAt(x + dx, y + dy); if (t !== '#') continue;
      // 壁に沿った薄いラック（奥行き0.16m）と、段の上の荷物
      const cx = x + .5 + dx * 0.42, cz = y + .5 + dy * 0.42, w = dx ? 0.16 : 0.95, d = dx ? 0.95 : 0.16;
      for (const sh of [0.3, 0.9, 1.5]) add(w, 0.03, d, rack, cx, sh, cz);
      for (const sh of [0.3, 0.9, 1.5]) for (let i = 0; i < 2; i++) if (rnd2(x, y, sh, i) > 0.3) { const s = 0.22 + rnd2(y, x, sh, i) * 0.15; add(dx ? 0.15 : s, s * 0.8, dx ? s : 0.15, rnd2(x, sh, y, i) > 0.5 ? cardM : crate[i % 3], cx + (dx ? 0 : (i - .5) * 0.45), sh + s * 0.4 + 0.02, cz + (dx ? (i - .5) * 0.45 : 0)); }
    }
  }
}
function rnd2(a, b, c, d) { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + d * 11.13) * 43758.5453; return v - Math.floor(v); }
// 店内の天井の防犯カメラ（黒い半球）
for (const [x, z] of [[7, 8], [30, 7], [12, 21], [44, 26], [29, 18], [50, 11], [60, 26], [66, 16]]) {
  if (tileAt(x, z) !== '_') continue;
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x151518)); m.rotation.x = Math.PI; m.position.set(x + .5, H - 0.01, z + .5); scene.add(m);
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: 0xff2020 })); l.position.set(x + .5, H - 0.13, z + .6); scene.add(l);
}
// 崩れた段ボールの山（ふさがったマスに出す）
const boxMats = [lam(0x8a6a44), lam(0x9c7a50), lam(0x7a5c3a)];
const rubbleGroup = new THREE.Group(); scene.add(rubbleGroup);
function buildRubble(cells, group = rubbleGroup, n = 7) {
  if (group === rubbleGroup) rubbleGroup.clear();
  for (const [x, y] of cells) for (let i = 0; i < n; i++) {
    const s = 0.35 + Math.random() * 0.25, m = new THREE.Mesh(unit, boxMats[i % 3]);
    m.scale.set(s, s * 0.8, s); m.position.set(x + .2 + Math.random() * .6, s * 0.4 + (i > 3 ? s * 0.8 : 0), y + .2 + Math.random() * .6); m.rotation.set(Math.random() * .4, Math.random() * 3, Math.random() * .4);
    group.add(m);
  }
}

// ---------- 遊び始めるたびに ----------
const R = {};
function resetRooms(saved) {
  G.room = Object.assign({ cam: 1, call: 1, phone: 1, breaker: 1, boxes: 1, stall: STALL_USES, drawer: 0, nosi: 1 }, saved || {});   // nosi：のしのしさま（js/nosi.js）がまだ出ていない
  Object.assign(R, { phoneDelay: -1, phoneT: 0, ringT: 0, inBackT: 0, boxT: 0, coldT: 0, inCold: false, mirrorLook: false, mirrorT: 0, mirrorCool: 0, knockT: 10 + Math.random() * 20 });
  G.camT = 0; G.camDots = null; G.call = null; G.breakerT = 0; G.hideT = 0;
  rubble.clear(); rubbleGroup.clear(); clearRoutes(); resetStacks(); lever.position.y = 1.3; drawScreen(false);
  G.shutterLift = 0; G.dockOpen = false; R.hold = false; R.liftSnd = 0; R.lureT = 0; R.peekT = 0; R.peekCool = 8;
  $('stall').style.display = 'none'; $('callmenu').style.display = 'none'; document.body.classList.remove('cold');
}

// ---------- 店内の怪異を、隠れている間は見失わせる ----------
function scare() {
  for (const o of [mon, guru, doro, byun, neji, okai, ...kasas]) { o.giveup = Math.max(o.giveup || 0, GIVEUP_SEC); o.chaseT = 0; }
  if (hiso.state === 'run') { hiso.giveup = GIVEUP_SEC; }
  peta.cool = Math.max(peta.cool || 0, GIVEUP_SEC);                       // ぺたぺたさん：しばらく当たらない
  if (shan.ring > 0) { shan.ring = 0; shan.cool = Math.max(shan.cool, 20); }   // しゃんしゃんさん：鈴が止まる
  mon.away = null;
}
function hide() {
  G.room.stall--; G.hideT = STALL_SEC; scare();
  $('stall').style.display = 'flex'; R.knockAt = 3 + Math.random() * 6; R.knocked = 0;
  burst({ vol: 0.2, freq: 1400, q: 3, dur: 0.05 });   // カチャ（鍵をかける）
  toast(`個室に隠れた（もう一度押すと出る。あと${G.room.stall}回）`);
}
function unhide(msg = '個室から出た') { G.hideT = 0; $('stall').style.display = 'none'; G.safeT = Math.max(G.safeT, 1.5); burst({ vol: 0.2, freq: 1400, q: 3, dur: 0.05 }); toast(msg); }

// ---------- 防犯カメラ ----------
function lookCamera() {
  G.room.cam = 0; G.camT = CAM_SEC; drawScreen(true); tone({ freq: 220, type: 'square', dur: 0.06, vol: 0.04 });
  R.camGhost = Math.random() < CAM_GHOST_P;
  toast('防犯カメラ：店内の怪異が、ミニマップに映った');
  if (R.camGhost) setTimeout(() => { if (G.camT > 0) { toast('……映像の、自分のすぐ後ろに、誰か立っている'); tone({ freq: 70, type: 'sawtooth', dur: 1.2, vol: 0.06, slide: 0.7 }); } }, 2200);
}
function camDots() {
  const d = [];
  if (!G.monsterOn) return d;
  if (G.noppe) d.push([mon.x, mon.z]);
  for (const o of [guru, byun, neji, okai, hiso, nico, peta]) if (o.on) d.push([o.x, o.z]);
  if (potsu.on && potsu.state !== 'gone') d.push([potsu.x, potsu.z]);
  if (yuka.state !== 'none' && yuka.state !== 'gone' && yuka.state !== 'saved') d.push([yuka.x, yuka.z]);
  if (R.camGhost) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw); d.push([p.x + s * 0.8, p.z + c * 0.8, '#eee']); }
  return d;
}

// ---------- 店内放送 ----------
const menu = $('callmenu');
function openCall() {
  const cats = Object.keys(catCells).filter(k => CAT_NAME[k]);
  menu.innerHTML = '<p>店内放送：どの売り場へ呼ぶ？</p>' + cats.map(k => `<b data-k="${k}">${CAT_NAME[k]}</b>`).join('') + '<b data-k="" class="x">やめる</b>';
  menu.style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}
menu.addEventListener('click', e => {
  const b = e.target.closest('b'); if (!b) return; e.stopPropagation();
  menu.style.display = 'none';
  const k = b.dataset.k; if (!k || G.state !== 'play' || !G.room.call) return;
  // 呼ぶ場所：その売り場の棚に面した床のどこか
  const spots = [];
  for (const [x, y] of catCells[k]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (tileAt(x + dx, y + dy) === '_' && !isSolid(x + dx, y + dy)) spots.push([x + dx, y + dy]);
  const s = spots[Math.floor(Math.random() * spots.length)]; if (!s) return;
  G.room.call = 0; G.call = { x: s[0] + .5, z: s[1] + .5, t: CALL_SEC };
  [880, 1109, 1319, 1760].forEach((f, i) => tone({ freq: f, dur: 0.35, vol: 0.05, at: i * 0.22 }));   // ピンポンパンポン
  setTimeout(() => say('店内放送', `${CAT_NAME[k]}売り場まで、お越しください`, 'low'), 1000);
  toast(`店内の怪異が、しばらく${CAT_NAME[k]}売り場へ集まる`);
});

// ---------- 電話 ----------
G.onDrawer = () => { if (G.room && G.room.phone) { G.room.phone = 0; R.phoneDelay = PHONE_DELAY; } };
function answer() {
  R.phoneT = 0; handset.position.y = 1.3;
  burst({ vol: 0.15, freq: 900, q: 2, dur: 0.06 });
  const lines = ['……もしもし。……閉店、しましたよ。', '……まだ、いますよね。'];
  say('電話', lines[0], 'low'); setTimeout(() => { if (G.state === 'play') say('電話', lines[1], 'low'); }, 3600);
  setTimeout(() => { handset.position.y = 1.04; tone({ freq: 420, type: 'square', dur: 0.25, vol: 0.03 }); tone({ freq: 420, type: 'square', dur: 0.25, vol: 0.03, at: 0.5 }); }, 7000);
}

// ---------- ブレーカー ----------
function raiseBreaker() {
  G.room.breaker = 0; G.breakerT = BREAKER_SEC; lever.position.y = 1.5;
  thud(0.5); burst({ vol: 0.3, freq: 1800, q: 2, dur: 0.06 }); tone({ freq: 120, type: 'sawtooth', dur: 1.5, vol: 0.03 });
  toast('ブレーカーを上げた。バックヤードが明るくなった。天井の気配が消えた');
}

// ---------- 近くでできること ----------
const near = (o, r) => o && Math.hypot(p.x - o.x, p.z - o.z) < r;
function roomAction() {
  if (G.state !== 'play') return null;
  if (G.hideT > 0) return { type: 'room', label: '個室から出る', btn: '出る', run: () => unhide() };
  if (R.phoneT > 0 && near(DESK, 1.5)) return { type: 'room', label: '電話に出る', btn: '出る', run: answer };
  // 引き出しが空っぽの回（西出入口も薬局も解放済み）：開けると空っぽで、電話が鳴る
  if (!G.room.drawer && G.keysEmptyDrawer && near(DESK, 1.05)) return { type: 'room', label: '机の引き出しを開ける', btn: '開ける', run: () => { G.room.drawer = 1; burst({ vol: 0.2, freq: 700, q: 1, dur: 0.15 }); toast('引き出しは、空っぽだった'); G.onDrawer(); } };
  if (near({ x: MONITOR.x, z: MONITOR.z - 0.9 }, 1.0)) return G.room.cam ? { type: 'room', label: '防犯カメラのモニターを見る', btn: '見る', run: lookCamera } : { type: 'none', label: '防犯カメラ：砂あらししか映らない' };
  if (near({ x: MIC.x, z: MIC.z + 0.9 }, 1.0)) return G.room.call ? { type: 'room', label: '店内放送をする', btn: '放送', run: openCall } : { type: 'none', label: '店内放送：もう声が出ない' };
  if (BREAKER && near({ x: BREAKER.x, z: BREAKER.z + 0.6 }, 1.2) && G.nosiChase) return { type: 'none', label: 'ブレーカー：レバーが、びくとも動かない' };   // のしのしさまに追われている間は使えない
  if (BREAKER && near({ x: BREAKER.x, z: BREAKER.z + 0.6 }, 1.2)) return G.room.breaker ? { type: 'room', label: 'ブレーカーを上げる', btn: '上げる', run: raiseBreaker } : { type: 'none', label: G.breakerT > 0 ? 'ブレーカー：上がっている' : 'ブレーカー：焦げて、もう上がらない' };
  // 搬入口のシャッターの開閉ボタン：会計したあとなら、出口がどこでも長押しで上げて出られる（早いけど、音で怪異が寄ってくる）
  if (SHUTTER_BTN && near(SHUTTER_BTN.front, 1.1)) {
    if (G.dockOpen || openCells.has(EXITS.dock.cells[0].join(','))) return { type: 'none', label: 'シャッター：開いている' };
    if (G.nosiChase) return { type: 'none', label: 'シャッターの開閉ボタン：押しても反応しない' };
    if (!G.paid) return { type: 'none', label: 'シャッターの開閉ボタン：会計が済むまで動かない' };
    return { type: 'room', label: `シャッターを上げる（長押し ${Math.floor((G.shutterLift || 0) * 100)}%）`, btn: '長押し', run: () => { R.hold = true; } };
  }
  if (inWC(p.x, p.z)) return G.room.stall > 0 ? { type: 'room', label: `個室に隠れる（あと${G.room.stall}回）`, btn: '隠れる', run: hide } : { type: 'none', label: '個室：もう隠れられない気がする' };
  return null;
}
G.roomAction = roomAction;

// ---------- 毎コマ ----------
// のしのしさまのチェイスのルートをランダムにする段ボールのバリケード（2026-12-18、まろ：逃げるとき簡単すぎた）。2026-12-21 からは使っていない（異界のあみだくじ js/amida.js に置きかえ。clearRoutes はそのまま呼ばれる）
// バックヤードの通路を横切って、段ボールを積む。1か所は必ず1マス（約1m）あけておく（あけるマスは毎回ランダム）ので、
// 通路は交互に左右へよけながら進むことになる。スタートからベーカリーの裏の扉まで、必ず歩いて行けるのを確かめてから置く
const ROUTE_MAX = 5, ROUTE_GAP = 7, ROUTE_FROM_PLAYER = 9;   // 最大の数、バリケードどうしの間かく（m）、いまの位置からの最小の距離（m）
const routeGroup = new THREE.Group(); scene.add(routeGroup);
let routeCells = [];
function clearRoutes() { for (const [x, y] of routeCells) rubble.delete(x + ',' + y); routeCells = []; routeGroup.clear(); resetPath(); }
function reachable(from, to, extra) {
  const seen = new Set([from.join(',')]), q = [from];
  while (q.length) {
    const [x, y] = q.shift(); if (x === to[0] && y === to[1]) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = nx + ',' + ny; if (seen.has(k) || isSolid(nx, ny) || extra.has(k) || nx < 0 || ny < 0 || nx >= W || ny >= D) continue; seen.add(k); q.push([nx, ny]); }
  }
  return false;
}
function blockRoutes() {
  clearRoutes();
  const start = [Math.floor(p.x), Math.floor(p.z)], goal = [2, 18];
  const ok = (x, y) => tileAt(x, y) === 'B' && !isSolid(x, y) && !deco.has(x + ',' + y) && !(x >= OFFICE.x0 - 1);   // 事務所の前はさける
  const run = (x, y, dx, dy) => { let a = 0, b = 0; while (ok(x - dx * (a + 1), y - dy * (a + 1)) && a < 4) a++; while (ok(x + dx * (b + 1), y + dy * (b + 1)) && b < 4) b++; return [...Array(a + b + 1)].map((_, i) => [x + dx * (i - a), y + dy * (i - a)]); };
  const bakeryDoor = tileAt(goal[0], goal[1]) === 'P';
  const cand = []; for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) if (ok(x, y)) cand.push([x, y]);
  const placed = [], cut = new Set();
  for (let i = 0; i < 300 && placed.length < ROUTE_MAX && cand.length; i++) {
    const [x, y] = cand[Math.floor(Math.random() * cand.length)];
    if (Math.hypot(x + .5 - p.x, y + .5 - p.z) < ROUTE_FROM_PLAYER) continue;
    if (Math.hypot(x + .5 - (goal[0] + .5), y + .5 - (goal[1] + .5)) < 5) continue;                  // ベーカリーの裏の扉の前には置かない（出待ち禁止とあわせて）
    if (placed.some(([a, b]) => Math.hypot(x - a, y - b) < ROUTE_GAP)) continue;
    const v = run(x, y, 0, 1), h = run(x, y, 1, 0), r = (v.length <= h.length ? v : h);
    if (r.length < 2 || r.length > 3) continue;                                                      // 通路を横切るのが2〜3マスの所だけ（広い部屋は置かない）
    if (r.some(([a, b]) => cut.has(a + ',' + b) || doorList.some(([dx, dz]) => Math.hypot(a + .5 - dx, b + .5 - dz) < 1.6))) continue;   // 脇の扉の真ん前もさける
    const gap = Math.floor(Math.random() * r.length), cells = r.filter((_, k) => k !== gap);
    const next = new Set([...cut, ...cells.map(([a, b]) => a + ',' + b)]);
    if (bakeryDoor && !reachable(start, goal, next)) continue;                                      // ふさぎきらない
    cells.forEach(([a, b]) => cut.add(a + ',' + b)); placed.push([x, y]);
  }
  routeCells = [...cut].map(k => k.split(',').map(Number));
  routeCells.forEach(([x, y]) => rubble.add(x + ',' + y)); buildRubble(routeCells, routeGroup, 9);
  resetPath();
  if (routeCells.length) { thud(0.8); for (let i = 0; i < 8; i++) burst({ vol: 0.3, freq: 300 + Math.random() * 500, q: 0.7, dur: 0.12, at: 0.05 + i * 0.1 }); toast('ガタガタ……どこかで、段ボールの崩れる音がした'); }
  return placed.length;
}
G.blockRoutes = blockRoutes; G.clearRoutes = clearRoutes;
// のしのしさま（js/nosi.js）が追いはじめたとき：上がっていたブレーカーは落ち、崩れた段ボールはどける（一本道で詰まないように）
G.calmRooms = () => {
  if (G.breakerT > 0) { G.breakerT = 0; lever.position.y = 1.3; thud(0.6); }
  if (R.boxT > 0) { R.boxT = 0; rubble.clear(); rubbleGroup.clear(); resetPath(); }
};
function updateRooms(dt) {
  // 薬局のテープ：鍵で外したら消える
  for (const k of TAPE) if (tapeMeshes[k]) tapeMeshes[k].visible = lockedCells.has(k);
  if (G.state !== 'play') { if (G.hideT > 0 && G.state !== 'carried') unhide(''); return; }
  const cx = Math.floor(p.x), cz = Math.floor(p.z), reg = regionAt(cx, cz);
  // 防犯カメラ
  if (G.camT > 0) { G.camT -= dt; G.camDots = camDots(); if (Math.random() < dt * 8) drawScreen(true); if (G.camT <= 0) { G.camT = 0; G.camDots = null; drawScreen(false); } }
  else if (near(MONITOR, 4) && Math.random() < dt * 6) drawScreen(false);
  // 店内放送
  if (G.call && (G.call.t -= dt) <= 0) G.call = null;
  // 電話
  if (R.phoneDelay > 0 && (R.phoneDelay -= dt) <= 0) { R.phoneDelay = -1; R.phoneT = PHONE_SEC; R.ringT = 0; }
  if (R.phoneT > 0) {
    R.phoneT -= dt; R.ringT -= dt; phoneLamp.material.color.set(Math.sin(performance.now() / 120) > 0 ? 0xff3030 : 0x331111);
    if (R.ringT <= 0) { const s = spatial(DESK.x, DESK.z, 30); for (let i = 0; i < 8; i++) tone({ freq: i % 2 ? 1250 : 1000, type: 'square', dur: 0.05, vol: 0.05 * s.vol + 0.004, at: i * 0.06, pan: s.pan }); R.ringT = 2.2; }
    if (R.phoneT <= 0) { R.phoneT = 0; phoneLamp.material.color.set(0x331111); }
  }
  // ブレーカー
  if (G.breakerT > 0 && (G.breakerT -= dt) <= 0) { G.breakerT = 0; lever.position.y = 1.3; thud(0.6); toast('バチン……ブレーカーが落ちた。また暗くなった'); }
  // 冷蔵庫（ウォークイン）：怪異は入ってこない。中にいると寒い
  const cold = tileAt(cx, cz) === 'C';
  if (cold !== R.inCold) { R.inCold = cold; document.body.classList.toggle('cold', cold); if (cold) toast('冷蔵庫の中：怪異は入ってこない。でも、寒い'); }
  if (cold) { R.coldT += dt; if (R.coldT >= COLD_SEC) { R.coldT = 0; hurt(1, '寒さで体が冷えきった'); } }
  else R.coldT = Math.max(0, R.coldT - dt);
  // 段ボールが崩れる：バックヤードの通路で、前のほうがふさがる
  if (reg === BACK && tileAt(cx, cz) === 'B' && !inOffice(p.x, p.z)) R.inBackT += dt;
  if (G.room.boxes && !G.nosiChase && R.inBackT >= BOX_AFTER && reg === BACK && (G.moveMode === 'walk' || G.moveMode === 'run') && Math.random() < dt * BOX_RATE) { const st = nearStack(); if (st) collapse(st); }
  if (R.boxT > 0 && (R.boxT -= dt) <= 0) { rubble.clear(); rubbleGroup.clear(); resetPath(); toast('崩れた段ボールを、押しのけられるようになった'); }
  // 個室に隠れている
  if (G.hideT > 0) {
    G.hideT -= dt; G.safeT = Math.max(G.safeT, 0.3);
    R.knockAt -= dt; if (R.knockAt <= 0 && R.knocked < 2) { knock(p.x + 0.8, p.z, 0.5); R.knocked++; R.knockAt = 4 + Math.random() * 4; }
    $('stallT').textContent = Math.ceil(G.hideT);
    if (G.hideT <= 0) unhide('……息が続かない。個室から出た');
  }
  updateShutter(dt);
  updatePeek(dt);
  // 鏡
  if (MIRROR) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), dx = MIRROR.x - p.x, dz = MIRROR.z - p.z, d = Math.hypot(dx, dz);
    const look = d < 2.2 && (fx * dx + fz * dz) / (d || 1) > 0.8 && inWC(p.x, p.z);
    R.mirrorCool = Math.max(0, R.mirrorCool - dt);
    if (look && !R.mirrorLook && R.mirrorCool <= 0) { R.mirrorCool = 8; if (Math.random() < MIRROR_P) { mirrorMat.map = mirrorTex.ghost; R.mirrorT = 2.5; tone({ freq: 90, type: 'sawtooth', dur: 1.0, vol: 0.05, slide: 0.6 }); } }
    if (R.mirrorT > 0 && ((R.mirrorT -= dt) <= 0 || !look)) { R.mirrorT = 0; mirrorMat.map = mirrorTex.plain; }
    R.mirrorLook = look;
  }
  // 封鎖されたトイレ：近くを通ると、たまにノックか水の流れる音
  if (SEALED && Math.hypot(p.x - SEALED.x, p.z - SEALED.z) < KNOCK_R && (R.knockT -= dt) <= 0) {
    R.knockT = 15 + Math.random() * 20;
    if (Math.random() < 0.5) knock(SEALED.x - 1, SEALED.z, 1); else flush(SEALED.x - 1, SEALED.z);
  }
}
addEventListener('keyup', e => { if (e.code === 'KeyE' || e.code === 'Space') R.hold = false; });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('act').addEventListener(ev, () => { R.hold = false; });
function updateShutter(dt) {
  if (!SHUTTER_BTN || G.dockOpen) { R.hold = false; return; }
  if (!R.hold || !G.paid || G.nosiChase || !near(SHUTTER_BTN.front, 1.3)) { R.hold = false; return; }
  G.shutterLift = Math.min(1, (G.shutterLift || 0) + dt / SHUTTER_HOLD);
  R.liftSnd -= dt; if (R.liftSnd <= 0) { R.liftSnd = 0.25; burst({ vol: 0.35, freq: 220 + Math.random() * 120, q: 0.8, dur: 0.22, type: 'lowpass' }); burst({ vol: 0.12, freq: 1800, q: 3, dur: 0.05, at: 0.1 }); }
  R.lureT -= dt; if (R.lureT <= 0) { R.lureT = 1; setLure(SHUTTER_BTN.x, SHUTTER_BTN.z - 0.5, SHUTTER_NOISE, 10); }   // ガラガラという音で、近くの怪異が寄ってくる
  if (G.shutterLift >= 1) { G.dockOpen = true; R.hold = false; EXITS.dock.cells.forEach(([x, y]) => openCells.add(x + ',' + y)); resetPath(); thud(0.7); toast('シャッターが上がりきった。搬入口から出られる'); }
}
function knock(x, z, v) { const s = spatial(x, z, 8); for (let i = 0; i < 3; i++) burst({ vol: 0.45 * v * (s.vol + 0.2), pan: s.pan, freq: 160, q: 0.8, dur: 0.07, type: 'lowpass', at: i * 0.28 }); }
function flush(x, z) { const s = spatial(x, z, 9); for (let i = 0; i < 14; i++) burst({ vol: 0.12 * (s.vol + 0.15) * (1 - i / 16), pan: s.pan, freq: 500 + i * 40, q: 0.6, dur: 0.2, at: i * 0.12 }); }
// 段ボールが崩れる：壁ぞいに積んだ段ボール（js/backstage.js）の前を通ろうとしたとき、前の通路へ崩れてふさぐ
const stacks = DECO.boxes.filter(([x, y]) => deco.has(x + ',' + y)).map(([x, y]) => {
  const d = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => tileAt(x + dx, y + dy) === 'B' && !deco.has((x + dx) + ',' + (y + dy)) && tileAt(x - dx, y - dy) === '#');
  if (!d) return null;
  const cells = []; for (let i = 1; i <= 4; i++) { const a = x + d[0] * i, b = y + d[1] * i; if (tileAt(a, b) !== 'B' || deco.has(a + ',' + b)) break; cells.push([a, b]); }
  if (!cells.length || cells.length > 3) return null;   // 通路を横切って、ちゃんとふさがる所だけ
  if (cells.some(([a, b]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ey]) => 'PLK'.includes(tileAt(a + ex, b + ey))))) return null;   // 扉の前はさける
  return { x, y, cells };
}).filter(Boolean);
function nearStack() {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  return stacks.find(st => {
    const [a, b] = st.cells[0], dx = a + .5 - p.x, dz = b + .5 - p.z, d = Math.hypot(dx, dz);
    return d > 1.6 && d < 4.5 && (dx * fx + dz * fz) / d > 0.5 && !st.cells.some(([u, v]) => u === Math.floor(p.x) && v === Math.floor(p.z));
  });
}
function collapse(st = nearStack() || stacks[0]) {
  if (!st) return;
  G.room.boxes = 0; R.boxT = BOX_SEC;
  for (const [a, b] of st.cells) rubble.add(a + ',' + b);
  buildRubble(st.cells); hideStack(st.x, st.y); resetPath();
  const [x, y] = st.cells[0], s = spatial(x + .5, y + .5, 14); thud(0.9); for (let i = 0; i < 6; i++) burst({ vol: 0.25 * (s.vol + 0.3), pan: s.pan, freq: 300 + Math.random() * 500, q: 0.7, dur: 0.12, at: 0.05 + i * 0.09 });
  toast('積んであった段ボールが崩れて、道がふさがった');
}
export { resetRooms, updateRooms, roomAction, inWC, OFFICE, R as roomState, collapse };
