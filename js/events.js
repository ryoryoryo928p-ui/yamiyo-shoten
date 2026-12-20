// 夜の途中の出来事：遊んでいる間に、ときどき起きる。ダメージはなく、びっくりさせるだけ（数字は案。先頭の定数で変えられる）
// - 冷凍ケースが開く：近くの冷凍ケースの扉がひとりでに開いて、冷気が流れ出る。しばらくして閉まる
// - 缶が浮く：床の上に、ジュースの缶がふわりと浮かんで、あとで落ちて転がる（2026-12-19、まろ「どこでも缶が湧いて落ちてくるけど怖くないから無しでいい」で、出ないようにした。仕組みは残してある）
// - 停電：店内の灯りが一瞬で消えて、しばらくして、ちらつきながら戻る
// - 床から浮き上がる：目の前の床から、偽物のヒタヒタさん（長い黒髪で顔が見えない白い服）が浮き上がって、しばらく漂って、沈んでいく（当たらない）
// - コピー機の暴走（2026-12-19 まろ案「コピー機からめちゃくちゃ印刷物が出てくる」）：コピー機（地図の「5」の1台め、js/registers.js）が勝手に動いて、
//   紙を12秒間ふき出す。紙は床に散らばって、その回が終わるまで残る（飾り。拾えない。走って踏むとカサッと鳴る）。
//   刷られているのは、のっぺりの顔・店の地図（いまいる所に×）・「たすけて」・誰かの後ろ姿など。
//   印刷している間は、その音で店内の怪異がコピー機の前へ寄っていく（店内放送 G.call と同じ仕組み。放送中は起きない）。1回の挑戦で1回だけ
import * as THREE from '../vendor/three.module.js';
import { STORE, BACK, regionAt, isSolid } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { freezerDoors } from './shelves.js';
import { onTubes } from './lights.js';
import { hitaMat } from './hita.js';
import { spatial, burst, tone, thud } from './sound.js';
import { randomFloor } from './grid.js';
import { copiers } from './registers.js';
import { tiles as MAP, W as MW, D as MD } from './map.js';

const FIRST_MIN = 35, FIRST_VAR = 25;        // 最初の出来事までの秒数（35〜60秒）
const NEXT_MIN = 30, NEXT_VAR = 35;          // そのあとの間（30〜65秒）
const WEIGHT = { freezer: 3, blackout: 2, rise: 2, copy: 3 };   // 缶が浮く（cans）は無しにした（2026-12-19 まろ）。戻すときは cans: 3 を足す
const BLACKOUT_SEC = 11;                     // 停電の長さ
const DOOR_OPEN = 1.7, DOOR_HOLD = 9;        // 扉の開く角度（ラジアン）、開いている秒数
const CAN_N = 6, CAN_FLOAT = 8;              // 缶の数、浮いている秒数
const COPY_SEC = 12, COPY_RATE = 8;          // コピー機：紙を出す秒数、1秒あたりの枚数（12秒で約100枚）
const COPY_NEAR = 4, COPY_FAR = 16;          // コピー機：プレイヤーがこの距離（m）の間にいるときだけ起きる
const PAPER_W = 0.21, PAPER_H = 0.297;       // 紙の大きさ（A4）

const S = { next: 0, startSeen: -1, act: null, last: '', lightF: 1, ambF: 1, copyDone: false, papers: [], stepCool: 0 };
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = t => t * t * (3 - 2 * t);
const inStore = () => regionAt(Math.floor(p.x), Math.floor(p.z)) === STORE;
const fwd = () => [-Math.sin(p.yaw), -Math.cos(p.yaw)];

// ---- 部品（最初に使うときに作る）----
let mistTex = null, canGeo = null, riseMesh = null;
function mist() {
  if (!mistTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(235,248,255,0.9)'); r.addColorStop(1, 'rgba(235,248,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    mistTex = new THREE.CanvasTexture(c);
  }
  return mistTex;
}
function riser() {
  if (!riseMesh) {
    const m = new THREE.MeshBasicMaterial({ map: hitaMat.map, transparent: true, alphaTest: 0.5, color: 0xc8c8d0 });
    riseMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.75), m); riseMesh.visible = false; scene.add(riseMesh);
  }
  return riseMesh;
}

// コピー機の紙：刷られている絵（粗いドット、コピーのかすれ）。最初に使うときに作る
let paperGeo = null, paperMats = null;
function paperTex(draw) {
  const c = document.createElement('canvas'); c.width = 42; c.height = 60; const g = c.getContext('2d');
  g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, 42, 60);
  draw(g);
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(20,20,20,${Math.random() * 0.35})`; g.fillRect(Math.floor(Math.random() * 42), Math.floor(Math.random() * 60), 1, 1); }   // トナーのかすれ
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, 42, 2); g.fillRect(0, 58, 42, 2);
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const PRINTS = [
  g => {   // のっぺりの顔：まっ黒の中に、目も口もない白い顔
    g.fillStyle = '#151515'; g.fillRect(3, 4, 36, 46);
    g.fillStyle = '#d8d8d2'; g.beginPath(); g.ellipse(21, 25, 10, 14, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#bdbdb6'; g.fillRect(14, 30, 14, 1);
  },
  g => {   // 店の地図：いまいる所に×
    g.fillStyle = '#222'; g.font = 'bold 6px sans-serif'; g.fillText('闇夜商店', 3, 8);
    const sx = 36 / MW, sy = 22 / MD;
    for (let y = 0; y < MD; y++) for (let x = 0; x < MW; x++) { const t = MAP[y][x]; if (t !== '_' && t !== '.') { g.fillStyle = t === '#' ? '#333' : '#888'; g.fillRect(3 + Math.floor(x * sx), 14 + Math.floor(y * sy), 1, 1); } }
    const px = 3 + Math.floor(p.x * sx), py = 14 + Math.floor(p.z * sy);
    g.fillStyle = '#b01010'; for (let i = -2; i <= 2; i++) { g.fillRect(px + i, py + i, 1, 1); g.fillRect(px + i, py - i, 1, 1); }
    g.fillStyle = '#555'; for (let i = 0; i < 5; i++) g.fillRect(3, 42 + i * 3, 20 + Math.floor(Math.random() * 15), 1);
  },
  g => {   // たすけて
    g.fillStyle = '#111'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center';
    for (let i = 0; i < 5; i++) g.fillText('たすけて', 21 + (Math.random() * 4 - 2), 12 + i * 10);
  },
  g => {   // 誰かの後ろ姿（頭と肩。まっ黒）
    g.fillStyle = '#9a9a94'; g.fillRect(3, 4, 36, 46);
    g.fillStyle = '#0e0e0e'; g.beginPath(); g.ellipse(21, 22, 7, 8, 0, 0, Math.PI * 2); g.fill(); g.fillRect(8, 30, 26, 20);
    g.fillStyle = '#222'; g.font = 'bold 5px sans-serif'; g.fillText('00:00', 4, 56);
  },
  g => {   // 真っ黒なページ（トナーの出すぎ）
    g.fillStyle = '#1b1b1b'; g.fillRect(2, 3, 38, 54);
  },
  g => {},  // 白紙
];
function paperMat() {
  if (!paperGeo) {
    paperGeo = new THREE.PlaneGeometry(PAPER_W, PAPER_H);
    paperMats = PRINTS.map(d => new THREE.MeshLambertMaterial({ map: paperTex(d), side: THREE.DoubleSide }));
  }
  const r = Math.random();   // 白紙と黒いページを少なめに
  return paperMats[r < 0.2 ? 0 : r < 0.36 ? 1 : r < 0.56 ? 2 : r < 0.74 ? 3 : r < 0.84 ? 4 : 5];
}
function clearPapers() { S.papers.forEach(o => scene.remove(o.m)); S.papers = []; }
// 紙1枚の動き：ふき出して、ひらひら落ちる。壁や棚には入らない
function flyPaper(o, dt, cell) {
  o.vx *= Math.exp(-1.1 * dt); o.vz *= Math.exp(-1.1 * dt);
  o.vy = Math.max(-0.9, o.vy - 9.8 * dt);                               // ひらひら：落ちる速さに上限
  o.ph += dt * o.fq;
  const sway = o.vy < 0 ? 0.35 : 0;
  const nx = o.m.position.x + (o.vx + Math.cos(o.ph) * sway) * dt, nz = o.m.position.z + (o.vz + Math.sin(o.ph * 0.7) * sway) * dt;
  const c = Math.floor(nx) + Math.floor(nz) * 1000;
  if (c === cell || !isSolid(Math.floor(nx), Math.floor(nz))) { o.m.position.x = nx; o.m.position.z = nz; } else { o.vx *= -0.3; o.vz *= -0.3; }
  o.m.position.y += o.vy * dt;
  o.m.rotation.x += o.sp[0] * dt; o.m.rotation.y += o.sp[1] * dt; o.m.rotation.z += o.sp[2] * dt;
  if (o.m.position.y <= o.floorY) {                                      // 着地：床にぺたっと
    const cx = Math.floor(o.m.position.x), cz = Math.floor(o.m.position.z);
    if (isSolid(cx, cz)) { o.m.visible = false; }                         // 機械の上などに落ちた分は見せない
    o.m.position.y = o.floorY; o.m.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2); o.down = true;
  }
}

// 近くの音（その場所から鳴る）
const at = (x, z, range, o) => { const s = spatial(x, z, range); burst({ ...o, vol: (o.vol || 0.3) * s.vol, pan: s.pan }); };

// ---- 出来事ごとの始まり（始められなければ false）----
const START = {
  freezer() {
    const c = freezerDoors.filter(f => { const d = Math.hypot(f.cx - p.x, f.cz - p.z); return d > 3 && d < 11; });
    if (!c.length) return false;
    const f = c[Math.floor(Math.random() * c.length)];
    const sp = Array.from({ length: 7 }, (_, i) => {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: mist(), transparent: true, depthWrite: false, opacity: 0 }));
      m.scale.set(0.9, 0.9, 1); m.visible = false; scene.add(m); return { m, ph: i / 7 };
    });
    S.act = { id: 'freezer', t: 0, f, sp, sound: 0 };
    at(f.cx, f.cz, 16, { vol: 0.5, freq: 1500, q: 0.7, dur: 0.7 });          // ぷしゅー
    const s = spatial(f.cx, f.cz, 16); tone({ freq: 380, type: 'sawtooth', dur: 0.5, vol: 0.05 * s.vol, slide: 1.5, pan: s.pan });   // きしむ音
    return true;
  },
  cans() {
    const [fx, fz] = fwd();
    const c = randomFloor(STORE, (x, y) => { const dx = x + .5 - p.x, dz = y + .5 - p.z, d = Math.hypot(dx, dz); return d > 3 && d < 6.5 && (dx * fx + dz * fz) / d > 0.5; })
      || randomFloor(STORE, (x, y) => { const d = Math.hypot(x + .5 - p.x, y + .5 - p.z); return d > 3 && d < 6.5; });
    if (!c) return false;
    if (!canGeo) canGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.16, 10);
    const COL = [0xe8402a, 0x2f8fd9, 0xf2c230, 0x3fae5a, 0xf4f4f4, 0xe86fa8];
    const cans = Array.from({ length: CAN_N }, (_, i) => {
      const col = COL[i % COL.length], m = new THREE.Mesh(canGeo, new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.55 }));
      const a = Math.random() * Math.PI * 2, r = 0.15 + Math.random() * 0.55;
      m.position.set(c[0] + .5 + Math.cos(a) * r, 0.06, c[1] + .5 + Math.sin(a) * r); scene.add(m);
      return { m, ph: Math.random() * 6, top: rnd(1.0, 1.8), vy: 0, down: false, lay: false, spin: [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], delay: i * 0.18 };
    });
    S.act = { id: 'cans', t: 0, cans, x: c[0] + .5, z: c[1] + .5, whoosh: false };
    return true;
  },
  blackout() {
    if (G.tonight === 'blackout' || !inStore()) return false;
    S.act = { id: 'blackout', t: 0 };
    thud(0.35); burst({ vol: 0.3, freq: 5000, q: 1, dur: 0.12 });            // ブツン
    tone({ freq: 70, type: 'sawtooth', dur: 1.6, vol: 0.06, slide: 0.5 });
    return true;
  },
  copy() {
    const c = copiers[0];
    if (!c || S.copyDone || G.call || !inStore()) return false;
    const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < COPY_NEAR || d > COPY_FAR) return false;
    S.copyDone = true;
    G.call = { x: c.x + c.ox, z: c.z + c.oz, t: COPY_SEC };              // 音で、店内の怪異がコピー機の前へ寄る（js/monster.js、js/guru.js）
    S.act = { id: 'copy', t: 0, c, out: 0, shh: 0, grr: 0, n: 0, beep: false };
    thud(0.3 * spatial(c.x, c.z, 20).vol + 0.02);                         // ガコン
    const s = spatial(c.x, c.z, 20); tone({ freq: 220, type: 'square', dur: 0.35, vol: 0.05 * s.vol, slide: 1.8, pan: s.pan });
    return true;
  },
  rise() {
    const [fx, fz] = fwd();
    const los = (x, z) => { for (let i = 1; i < 10; i++) if (isSolid(Math.floor(p.x + (x - p.x) * i / 10), Math.floor(p.z + (z - p.z) * i / 10))) return false; return true; };
    const c = randomFloor(STORE, (x, y) => { const dx = x + .5 - p.x, dz = y + .5 - p.z, d = Math.hypot(dx, dz); return d > 4 && d < 7 && (dx * fx + dz * fz) / d > 0.64 && los(x + .5, y + .5); });
    if (!c) return false;
    riser().visible = true;
    S.act = { id: 'rise', t: 0, x: c[0] + .5, z: c[1] + .5, sn: 0 };
    return true;
  },
};

// ---- 毎コマの動き（終わったら true）----
const STEP = {
  freezer(a, dt) {
    const f = a.f, T = DOOR_HOLD + 2.4;
    const ang = a.t < 0.8 ? ease(a.t / 0.8) : a.t < DOOR_HOLD + 0.8 ? 1 : 1 - ease((a.t - DOOR_HOLD - 0.8) / 1.6);
    f.door.rotation.y = -DOOR_OPEN * Math.max(0, ang);
    const out = Math.max(0, ang);
    a.sp.forEach(s => {                                                    // 冷気：中から出て、床へ流れる
      const k = (a.t * 0.45 + s.ph) % 1, o = 0.15 + k * 1.3, side = Math.sin(s.ph * 40) * 0.35;
      s.m.visible = out > 0.05;
      s.m.position.set(f.cx + f.ox * o + f.oz * side, 1.2 - k * 0.95, f.cz + f.oz * o - f.ox * side);
      s.m.material.opacity = out * 0.32 * Math.sin(Math.PI * k); s.m.scale.setScalar(0.7 + k * 0.9);
    });
    a.sound -= dt; if (a.t > 0.8 && a.t < DOOR_HOLD && a.sound <= 0) { at(f.cx, f.cz, 14, { vol: 0.12, freq: 2600, q: 0.6, dur: 0.5 }); a.sound = 0.5; }   // 冷気の音
    if (a.t >= DOOR_HOLD + 2.4 - 0.05 && !a.shut) { a.shut = true; thud(0.12 * spatial(f.cx, f.cz, 14).vol + 0.01); }
    return a.t >= T;
  },
  cans(a, dt) {
    let done = true;
    if (!a.whoosh) { a.whoosh = true; at(a.x, a.z, 16, { vol: 0.35, freq: 900, q: 0.5, dur: 0.9 }); }
    for (const c of a.cans) {
      const t = a.t - c.delay, m = c.m; if (t < 0) { done = false; continue; }
      if (!c.down) {
        const k = Math.min(1, t / 2.2), y = 0.06 + (c.top - 0.06) * ease(k) + Math.sin(a.t * 1.7 + c.ph) * 0.06 * k;
        m.position.y = y; m.rotation.x += c.spin[0] * dt * 0.8; m.rotation.y += c.spin[1] * dt * 0.8; m.rotation.z += c.spin[2] * dt * 0.8;
        if (a.t > CAN_FLOAT + c.delay) { c.down = true; c.vy = 0; }
        done = false;
      } else if (!c.lay) {
        c.vy -= 9.8 * dt; m.position.y += c.vy * dt;
        if (m.position.y <= 0.045) {
          m.position.y = 0.045; m.rotation.set(0, m.rotation.y, Math.PI / 2); c.lay = true; c.layT = 0;
          const s = spatial(m.position.x, m.position.z, 16); tone({ freq: 1100 + Math.random() * 500, type: 'triangle', dur: 0.12, vol: 0.18 * s.vol, slide: 0.7, pan: s.pan });   // カン
          burst({ vol: 0.12 * s.vol, pan: s.pan, freq: 4200, q: 1.5, dur: 0.05 });
        }
        done = false;
      } else {
        c.layT += dt; m.position.x += Math.cos(c.ph) * dt * 0.1 * Math.max(0, 1 - c.layT); m.position.z += Math.sin(c.ph) * dt * 0.1 * Math.max(0, 1 - c.layT);
        if (c.layT < 4) done = false; else m.visible = false;
      }
    }
    return done;
  },
  blackout(a) {
    const T = BLACKOUT_SEC, k = T - a.t;
    let f = a.t < T - 2.6 ? 0 : (Math.sin(a.t * 38) > 0.15 ? 1 : 0);        // 最後の2.6秒は、ちらつきながら戻る
    if (k <= 0.4) f = 1;
    if (!a.on && f === 1 && a.t > T - 2.6) { a.on = true; tone({ freq: 90, type: 'sawtooth', dur: 0.6, vol: 0.05, slide: 2 }); }
    S.lightF = f; S.ambF = f ? 1 : 0.35;
    onTubes.material.color.setHex(f ? 0xe8f4ff : 0x2a2d33);
    return a.t >= T;
  },
  copy(a, dt) {
    const c = a.c, s = spatial(c.x, c.z, 22), on = a.t < COPY_SEC;
    c.lamp.material.color.setHex(on ? (Math.floor(a.t / 0.2) % 2 ? 0x40ff60 : 0x103010) : 0xff3020);   // 動いている間は緑の点滅、止まったら赤（紙づまり）
    if (on) {
      a.out += dt * COPY_RATE;
      while (a.out >= 1) {
        a.out -= 1 + (Math.random() - 0.5) * 0.4;
        const side = (Math.random() - 0.5) * 0.4, sp = rnd(1.0, 3.2), sd = rnd(-1.3, 1.3);
        const m = new THREE.Mesh(paperGeo || (paperMat(), paperGeo), paperMat());
        m.position.set(c.x + c.ox * 0.34 - c.oz * side, 0.95, c.z + c.oz * 0.34 + c.ox * side);
        m.rotation.set(rnd(-1, 1), rnd(0, 6.3), rnd(-1, 1)); scene.add(m);
        S.papers.push({ m, vx: c.ox * sp - c.oz * sd, vz: c.oz * sp + c.ox * sd, vy: rnd(0.6, 2.0), ph: rnd(0, 6.3), fq: rnd(3, 6),
          sp: [rnd(-6, 6), rnd(-4, 4), rnd(-6, 6)], floorY: 0.004 + (a.n++ % 60) * 0.0004, down: false, cell: Math.floor(c.x) + Math.floor(c.z) * 1000 });
        burst({ vol: 0.16 * s.vol, pan: s.pan, freq: 3200 + Math.random() * 1500, q: 0.9, dur: 0.09 });   // シャッ
      }
      a.grr -= dt; if (a.grr <= 0) { a.grr = 0.09; burst({ vol: 0.14 * s.vol, pan: s.pan, freq: 170, q: 0.8, dur: 0.08, type: 'lowpass' }); }   // ガガガ
    } else if (!a.beep) {
      a.beep = true;                                                         // ピーッ（紙づまり）
      tone({ freq: 2100, type: 'square', dur: 0.5, vol: 0.06 * s.vol + 0.005, pan: s.pan }); tone({ freq: 2100, type: 'square', dur: 0.8, vol: 0.06 * s.vol + 0.005, at: 0.65, pan: s.pan });
    }
    let flying = false;
    for (const o of S.papers) if (!o.down) { flyPaper(o, dt, o.cell); flying = true; }
    return !on && !flying && a.t > COPY_SEC + 1.6;
  },
  rise(a, dt) {
    const m = riser(), T = 6.6;
    const k = a.t < 2.8 ? ease(a.t / 2.8) : a.t < 4.6 ? 1 : 1 - ease((a.t - 4.6) / 2);
    m.position.set(a.x, -0.95 + (1.1 + 0.95) * k + (k === 1 ? Math.sin(a.t * 2) * 0.03 : 0), a.z);   // 床から出てくる（床の下は見えない）
    m.rotation.y = Math.atan2(p.x - a.x, p.z - a.z);
    a.sn -= dt; if (a.sn <= 0 && a.t < 5.6) { const s = spatial(a.x, a.z, 12); burst({ vol: 0.22 * s.vol, pan: s.pan, freq: 700 + Math.random() * 300, q: 0.8, dur: 0.5, type: 'lowpass' }); a.sn = 0.9 + Math.random() * 0.4; }   // 息のような、低い音
    return a.t >= T;
  },
};

// ---- 終わりの片づけ ----
function cleanup(a) {
  if (a.id === 'freezer') { a.f.door.rotation.y = 0; a.sp.forEach(s => { scene.remove(s.m); s.m.material.dispose(); }); }
  if (a.id === 'cans') a.cans.forEach(c => { scene.remove(c.m); c.m.material.dispose(); });
  if (a.id === 'blackout') { S.lightF = 1; S.ambF = 1; onTubes.material.color.setHex(0xe8f4ff); }
  if (a.id === 'rise') { riser().visible = false; }
  if (a.id === 'copy') {                                                    // 途中で止まったら、飛んでいる紙はその場で床に落とす
    for (const o of S.papers) if (!o.down) { o.m.position.y = o.floorY; o.m.rotation.set(-Math.PI / 2, 0, Math.random() * 6.3); o.down = true; if (isSolid(Math.floor(o.m.position.x), Math.floor(o.m.position.z))) o.m.visible = false; }
    if (a.t < COPY_SEC && G.call && G.call.t <= COPY_SEC) G.call = null;
  }
}
function stop() { if (S.act) { cleanup(S.act); S.act = null; } }

function trigger(id) {
  stop();
  if (!START[id]) return false;
  const ok = START[id](); if (ok) S.last = id; return ok;
}
function pick() {
  if (G.forceEvent) return trigger(G.forceEvent);
  const ids = Object.keys(WEIGHT).filter(i => i !== S.last);
  while (ids.length) {
    const sum = ids.reduce((s, i) => s + WEIGHT[i], 0); let r = Math.random() * sum, id = ids[0];
    for (const i of ids) { r -= WEIGHT[i]; if (r < 0) { id = i; break; } }
    if (trigger(id)) return true;
    ids.splice(ids.indexOf(id), 1);                                       // 始められなかったら、別のものにする
  }
  return false;
}

function updateEvents(dt) {
  if (S.startSeen !== G.startTime) {   // 遊びはじめたら、最初から数えなおす（散らばった紙も片づける）
    S.startSeen = G.startTime; stop(); S.next = FIRST_MIN + Math.random() * FIRST_VAR; S.last = ''; S.copyDone = false; clearPapers();
    copiers.forEach(c => c.lamp.material.color.setHex(0x1c2a1c));
  }
  if (G.state !== 'play') { if (S.act) stop(); return; }
  S.stepCool -= dt;
  if (G.moveMode === 'run' && S.stepCool <= 0 && S.papers.length) {                    // 床の紙を走って踏むと、カサッ（音だけ）
    for (const o of S.papers) if (o.down && o.m.visible && Math.hypot(o.m.position.x - p.x, o.m.position.z - p.z) < 0.3) {
      burst({ vol: 0.12, freq: 2600 + Math.random() * 1200, q: 0.7, dur: 0.12 }); S.stepCool = 0.35; break;
    }
  }
  if (S.act) { S.act.t += dt; if (STEP[S.act.id](S.act, dt)) { stop(); S.next = NEXT_MIN + Math.random() * NEXT_VAR; } return; }
  if (G.freezeT > 0 || regionAt(Math.floor(p.x), Math.floor(p.z)) === BACK) return;   // 入ってすぐと、バックヤードでは起きない
  S.next -= dt; if (S.next <= 0) { if (!pick()) S.next = 5; }
}
const lightEv = () => S.lightF, ambientEv = () => S.ambF;
export { updateEvents, trigger as triggerEvent, lightEv, ambientEv, S as evState };
