// 夜の途中の出来事：遊んでいる間に、ときどき起きる。ダメージはなく、びっくりさせるだけ（数字は案。先頭の定数で変えられる）
// - 冷凍ケースが開く：近くの冷凍ケースの扉がひとりでに開いて、冷気が流れ出る。しばらくして閉まる
// - 缶が浮く：床の上に、ジュースの缶がふわりと浮かんで、あとで落ちて転がる
// - 停電：店内の灯りが一瞬で消えて、しばらくして、ちらつきながら戻る
// - 床から浮き上がる：目の前の床から、ひそひそさんに似た影が浮き上がって、こちらを向いて、沈んでいく（当たらない）
import * as THREE from '../vendor/three.module.js';
import { STORE, BACK, regionAt, isSolid } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { freezerDoors } from './shelves.js';
import { onTubes } from './lights.js';
import { hisoTex } from './hiso.js';
import { spatial, burst, tone, thud } from './sound.js';
import { randomFloor } from './grid.js';

const FIRST_MIN = 35, FIRST_VAR = 25;        // 最初の出来事までの秒数（35〜60秒）
const NEXT_MIN = 30, NEXT_VAR = 35;          // そのあとの間（30〜65秒）
const WEIGHT = { freezer: 3, cans: 3, blackout: 2, rise: 2 };
const BLACKOUT_SEC = 11;                     // 停電の長さ
const DOOR_OPEN = 1.7, DOOR_HOLD = 9;        // 扉の開く角度（ラジアン）、開いている秒数
const CAN_N = 6, CAN_FLOAT = 8;              // 缶の数、浮いている秒数

const S = { next: 0, startSeen: -1, act: null, last: '', lightF: 1, ambF: 1 };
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
    const m = new THREE.MeshBasicMaterial({ map: hisoTex.back, transparent: true, alphaTest: 0.5, color: 0xc8c8d0 });
    riseMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.7), m); riseMesh.visible = false; scene.add(riseMesh);
  }
  return riseMesh;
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
  rise() {
    const [fx, fz] = fwd();
    const los = (x, z) => { for (let i = 1; i < 10; i++) if (isSolid(Math.floor(p.x + (x - p.x) * i / 10), Math.floor(p.z + (z - p.z) * i / 10))) return false; return true; };
    const c = randomFloor(STORE, (x, y) => { const dx = x + .5 - p.x, dz = y + .5 - p.z, d = Math.hypot(dx, dz); return d > 4 && d < 7 && (dx * fx + dz * fz) / d > 0.64 && los(x + .5, y + .5); });
    if (!c) return false;
    const m = riser(); m.material.map = hisoTex.back; m.material.needsUpdate = true; m.visible = true;
    S.act = { id: 'rise', t: 0, x: c[0] + .5, z: c[1] + .5, face: false, sn: 0 };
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
  rise(a, dt) {
    const m = riser(), T = 6.6;
    const k = a.t < 2.8 ? ease(a.t / 2.8) : a.t < 4.6 ? 1 : 1 - ease((a.t - 4.6) / 2);
    m.position.set(a.x, -0.9 + (1.05 + 0.9) * k + (k === 1 ? Math.sin(a.t * 2) * 0.03 : 0), a.z);   // 床から出てくる（床の下は見えない）
    m.rotation.y = Math.atan2(p.x - a.x, p.z - a.z);
    if (a.t > 3.9 && !a.face) { a.face = true; m.material.map = hisoTex.front; m.material.needsUpdate = true; burst({ vol: 0.16, freq: 2500, q: 0.6, dur: 0.35 }); }
    a.sn -= dt; if (a.sn <= 0 && a.t < 5.6) { const s = spatial(a.x, a.z, 12); burst({ vol: 0.18 * s.vol, pan: s.pan, freq: 4200 + Math.random() * 1800, q: 1.5, dur: 0.06 + Math.random() * 0.1 }); a.sn = 0.07 + Math.random() * 0.25; }   // ひそひそ声
    return a.t >= T;
  },
};

// ---- 終わりの片づけ ----
function cleanup(a) {
  if (a.id === 'freezer') { a.f.door.rotation.y = 0; a.sp.forEach(s => { scene.remove(s.m); s.m.material.dispose(); }); }
  if (a.id === 'cans') a.cans.forEach(c => { scene.remove(c.m); c.m.material.dispose(); });
  if (a.id === 'blackout') { S.lightF = 1; S.ambF = 1; onTubes.material.color.setHex(0xe8f4ff); }
  if (a.id === 'rise') { riser().visible = false; }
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
  if (S.startSeen !== G.startTime) { S.startSeen = G.startTime; stop(); S.next = FIRST_MIN + Math.random() * FIRST_VAR; S.last = ''; }   // 遊びはじめたら、最初から数えなおす
  if (G.state !== 'play') { if (S.act) stop(); return; }
  if (S.act) { S.act.t += dt; if (STEP[S.act.id](S.act, dt)) { stop(); S.next = NEXT_MIN + Math.random() * NEXT_VAR; } return; }
  if (G.freezeT > 0 || regionAt(Math.floor(p.x), Math.floor(p.z)) === BACK) return;   // 入ってすぐと、バックヤードでは起きない
  S.next -= dt; if (S.next <= 0) { if (!pick()) S.next = 5; }
}
const lightEv = () => S.lightF, ambientEv = () => S.ambF;
export { updateEvents, trigger as triggerEvent, lightEv, ambientEv, S as evState };
