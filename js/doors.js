// ドア：スイングドア、トイレの引き戸、出入口（自動ドアとシャッター）と誘導灯
import * as THREE from '../vendor/three.module.js';
import { SOLID, W, D, tileAt, EXITS, openCells, lockedCells, tempLocked } from './map.js';
import { scene } from './scene.js';
import { unit, stripe, swingCells, slideCells } from './store.js';
import { G, p, mon } from './state.js';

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
    const cells = Array.from({ length: n }, (_, i) => (x + wx * i) + ',' + (y + wy * i));   // この戸がふさぐマス（鍵がかかっているか見る）
    swingDoors.push({ cx: g.position.x, cz: g.position.z, alongZ, half, locked, leaves, a: 0, dir: 1, cells });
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
    const who = [[p.x, p.z]]; if (G.monsterOn && G.noppe) who.push([mon.x, mon.z]);
    for (const [wx, wz] of who) {
      const lz = d.alongZ ? wz - d.cz : wx - d.cx, lx = d.alongZ ? wx - d.cx : d.cz - wz;
      if (Math.abs(lz) < 1.3 && Math.abs(lx) < 0.7) target = 0.88;
    }
    d.a += (target - d.a) * Math.min(1, dt * (target ? 6 : 2.5));
    d.panel.position.x = d.pull * d.a;
  }
  for (const d of swingDoors) {
    const who = [[p.x, p.z]]; if (G.monsterOn && G.noppe) who.push([mon.x, mon.z]);
    let target = d.cells.some(k => G.holdOpen === k) ? 1.35 : 0;   // のしのしさまが扉の向こうから見ている間は、開いたまま（js/nosi.js）
    const shut = d.cells.some(k => lockedCells.has(k) || tempLocked.has(k));           // 鍵がかかっている間は開かない（開いていたら閉じる）
    for (const [wx, wz] of shut ? [] : who) {
      const lz = d.alongZ ? wz - d.cz : wx - d.cx, lx = d.alongZ ? wx - d.cx : d.cz - wz;
      if (Math.abs(lz) < 1.3 && Math.abs(lx) < d.half + 0.2) { if (d.a < 0.05) d.dir = lz > 0 ? 1 : -1; target = 1.35; }
    }
    d.a += (target - d.a) * Math.min(1, dt * (target ? 7 : 3));    // 開くのは速く、閉じるのはゆっくり
    for (const l of d.leaves) l.hinge.rotation.y = -l.side * d.dir * d.a;
  }
}

// ---------- 出入口の扉：ガラスの自動ドア（右・左）とシャッター（搬入口）。上に誘導灯の箱。本物の出口だけ点灯 ----------
const exitDoors = [], innerDoors = [];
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
  const label = (txt, bg, fg, k = 1) => new THREE.MeshLambertMaterial({ map: canvasTex(128 * k, 32 * k, g => { g.fillStyle = bg; g.fillRect(0, 0, 128 * k, 32 * k); g.fillStyle = fg; g.font = 'bold ' + 18 * k + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64 * k, 17 * k); }) });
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
      // 西出入口の封鎖（解放済みで、その回に使うときだけ外す）
      if (e.name === 'left') { d.seal = new THREE.Group(); g.add(d.seal); box(d.seal, n - 0.1, 2.3, 0.2, sealMat, 0, 1.15, inLocal * 0.2); box(d.seal, n, 0.25, 0.1, stripe, 0, 1.0, inLocal * 0.33); box(d.seal, n, 0.25, 0.1, stripe, 0, 1.6, inLocal * 0.33); }
    } else {
      d.shutter = box(g, n, 2.3, 0.08, shutterMat, 0, 1.15, 0);
      shutterTex.repeat.set(n, 1);
      box(g, n, 0.08, 0.12, alu, 0, 0.04, 0);                     // 下の座
      const lb = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), label('搬入口', '#e8c82a', '#222', 3));   // 2ブロック分の大きさ
      lb.position.set(0, 1.6, inLocal * 0.06); lb.rotation.y = inLocal > 0 ? 0 : Math.PI; g.add(lb); d.label = lb;
    }
    // 誘導灯の箱（扉の上、内側の面）
    const sg = new THREE.Group(); sg.position.set(0, 2.62, inLocal * 0.56); g.add(sg);
    box(sg, 0.7, 0.28, 0.1, signBody, 0, 0, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.24), signOff); face.position.z = inLocal * 0.051; face.rotation.y = inLocal > 0 ? 0 : Math.PI; sg.add(face);
    d.sign = face;
    d.signPos = new THREE.Vector3(e.cx + (e.alongX ? 0 : e.inX * 0.9), 2.4, e.cz + (e.alongX ? e.inZ * 0.9 : 0));
    exitDoors.push(d);
  }
  // 風除室の内側の自動ドア（W）：外の出入口と二重になる。鍵はなく、近づくといつでも開く（2026-12-19、まろ）
  const seen = new Set();
  for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
    if (tileAt(x, y) !== 'W' || seen.has(x + ',' + y)) continue;
    const cells = []; for (let i = x; tileAt(i, y) === 'W'; i++) { cells.push([i, y]); seen.add(i + ',' + y); }
    const n = cells.length, cx = x + n / 2, cz = y + .5, g = new THREE.Group(); g.position.set(cx, 0, cz); scene.add(g);
    const inLocal = SOLID.has(tileAt(x, y - 1)) ? 1 : -1;
    const d = { e: { cx, cz, cells, kind: 'inner' }, g, a: 0, panels: [] };
    box(g, 0.08, 2.3, 0.14, alu, -n / 2 + 0.04, 1.15, 0); box(g, 0.08, 2.3, 0.14, alu, n / 2 - 0.04, 1.15, 0); box(g, n, 0.1, 0.16, alu, 0, 2.27, 0);
    for (const side of [-1, 1]) {
      const pg = new THREE.Group(); g.add(pg); const w = n / 2 - 0.06;
      box(pg, w, 2.12, 0.03, glass, side * w / 2, 1.1, 0);
      box(pg, w, 0.06, 0.05, alu, side * w / 2, 2.15, 0); box(pg, w, 0.1, 0.05, alu, side * w / 2, 0.07, 0);
      box(pg, 0.05, 2.15, 0.05, alu, side * (w - 0.025), 1.1, 0); box(pg, 0.05, 2.15, 0.05, alu, side * 0.025, 1.1, 0);
      d.panels.push({ pg, side, w });
    }
    for (const s of [1, -1]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), label('自動ドア', '#e8eef2', '#2a5a8a')); st.position.set(0, 1.05, s * 0.04); st.rotation.y = s > 0 ? 0 : Math.PI; g.add(st); }
    innerDoors.push(d);
  }
  var exitLight = new THREE.PointLight(0x3dff7a, 4, 7, 2); exitLight.position.set(0, -10, 0); scene.add(exitLight);
  var setExitSigns = name => {
    for (const d of exitDoors) d.sign.material = d.e.name === name ? signOn : signOff;
    const cur = exitDoors.find(d => d.e.name === name);
    if (cur) exitLight.position.copy(cur.signPos); else exitLight.position.set(0, -10, 0);
  };
  var signMats = { on: signOn, off: signOff };
  var setSeal = sealed => { const d = exitDoors.find(d => d.seal); if (d) d.seal.visible = sealed; };
}
function updateExitDoors(dt) {
  for (const d of exitDoors) {
    const open = openCells.has(d.e.cells[0][0] + ',' + d.e.cells[0][1]);
    const near = Math.hypot(p.x - d.e.cx, p.z - d.e.cz) < 2.6;
    // シャッターは、開閉ボタンを長押ししている途中なら、その分だけ上がっている（js/rooms.js の G.shutterLift）
    const target = open && (d.e.kind === 'shutter' || near) ? 1 : d.e.kind === 'shutter' ? (G.shutterLift || 0) : 0;
    d.a += (target - d.a) * Math.min(1, dt * (d.e.kind === 'shutter' ? 2 : target ? 5 : 2.5));
    for (const q of d.panels) q.pg.position.x = q.side * q.w * 0.95 * d.a;
    if (d.shutter) { const k = Math.max(0.04, 1 - d.a); d.shutter.scale.y = 2.3 * k; d.shutter.position.y = 2.3 - 2.3 * k / 2; d.label.visible = d.a < 0.5; }
  }
  updateInnerDoors(dt);
}

function updateInnerDoors(dt) {
  for (const d of innerDoors) {
    const target = Math.hypot(p.x - d.e.cx, p.z - d.e.cz) < 2.6 ? 1 : 0;
    d.a += (target - d.a) * Math.min(1, dt * (target ? 5 : 2.5));
    for (const q of d.panels) q.pg.position.x = q.side * q.w * 0.95 * d.a;
  }
}
export { updateInnerDoors, swingDoors, slideDoors, exitDoors, updateDoors, updateExitDoors, setExitSigns, setSeal, signMats };
