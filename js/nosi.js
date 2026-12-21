// のしのしさま（2026-12-18、まろの依頼。見た目はまろOK）：バックヤード専用の固定イベント。抽選の枠には入らない
// - 起きる条件：事務所の引き出しの鍵（西出入口の鍵。西を解放済みなら、代わりに入っている薬局の鍵）を持って、事務所を出たとき。
//   1回の挑戦で1回だけ（G.room.nosi、途中セーブにも残る）。怪異 OFF／見学モードでは起きない
// - 事務所を出た直後：右（食堂の方）で「バタン」→ 赤く暗転して、別の空間「異界のあみだ」（js/amida.js）に立っている（2026-12-21、まろ）
//   → 後ろの床から浮かび上がる（CUT_SEC から GRACE_SEC）→ 追ってくる。間の壁は乗りこえる（CLIMB_SEC）。奥の扉をくぐると、ベーカリーの裏の扉から売場へ
// - 見つめても止まらない。走れば少しずつ離れる、歩きでは追いつかれる速さ（SPEED）。触れると体力-1（即死しない）。
//   触れたあとは STUN_SEC 止まって、少し下がる
// - 追われている間：売り場へ出られるのはベーカリーの裏の扉だけ（立入禁止の扉と冷蔵庫の扉は閉まる。js/map.js の tempLocked）。
//   ほかのバックヤードの怪異は出てこない、ブレーカーは使えない、段ボールは崩れない（js/rooms.js、js/main.js）
// - ベーカリーの裏の扉を抜けて売場に出たら終わり。扉の向こうからじっと見て（STARE_SEC）、消える。その回はもう出ない
// - 足音「のし、のし」は近いほど大きい。音を消していても、画面の下の字幕で、バタンと足音（近さと向き）が分かる
import * as THREE from '../vendor/three.module.js';
import { OFFICE as ROOM, W, D, tileAt, regionAt, BACK, STORE, tempLocked } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { NOSI, NOSI_PAL } from './sprites.js';
import { shokudo } from './backstage.js';
import { bfsFrom, nextStep, stepTo } from './grid.js';
import { hurt, toast } from './shop.js';
import { spatial, burst, tone, thud } from './sound.js';
import { resetPath } from './monster.js';
import { letterbox } from './letterbox.js';
import { amida, amidaEnter, amidaLeave, amidaClear, veilFade, atExit, chaseStep, clearFallen, spawnSpot, ikaiCell, ikaiToCell, CLEAR_SEC } from './amida.js';

// ---------- 数値（案） ----------
const CUT_SEC = 1.6;        // バタンから、後ろの床から浮かび上がりはじめるまで（この間も、MOVE_LOCK のあとは操作が戻っている）
const MOVE_LOCK = 0.9;   // 足が止まる秒数（2026-12-21：異界へ飛ぶので、食堂の扉へ視点を向けるのはやめた）。もとの説明：足が止まる秒数（2026-12-18：あとまで視点が固定されると言われたので短くした）
const GRACE_SEC = 1.2;      // 浮かび上がる秒数（そのあと追いはじめる）。2026-12-21：2.0→1.2（まろ：逃げるのが簡単すぎた）
const SPEED = 4.8;          // 近くで追う速さ（m/秒）。プレイヤーは歩き3.0、走り5.2、忍び足1.5。のっぺり2.4
// 離れるほど速い（2026-12-21、まろ：逃げるのが簡単すぎた）。道のりで FAR m より遠いと SPEED_FAR、MID m より遠いと SPEED_MID。
// 走っていても5〜6m後ろに張りつき、あみだ（js/amida.js）で迷うと追いつかれる。速さは ACCEL m/秒² でなめらかに変わる
const MID = 5, FAR = 10, SPEED_MID = 5.4, SPEED_FAR = 6.2, ACCEL = 2.5;
const CLIMB_SEC = 0.5;      // 異界のあみだ（js/amida.js）の間の壁を乗りこえる秒数（1マスをこの秒数で進む）
const VEIL_IN = 0.5, VEIL_OUT = 0.7, EXIT_IN = 0.25, EXIT_OUT = 0.6;   // 赤い暗転：バタンから暗くなる秒数・明ける秒数、奥の扉をくぐったときの秒数
const OX_C = s => s.tx, OZ_C = s => s.tz;   // 倒れた段ボールのマスの中心（chaseStep の行き先）
const OUT_SPOT = { x: 2.5, z: 19.6, yaw: Math.PI };   // 異界から出る所：ベーカリーの裏の扉 (2,18) の売場側、売場を向く
const HIT_R = 0.9, DAMAGE = 1, STUN_SEC = 2.5, BACKOFF = 1.5;   // 触れる距離、体力、触れたあと止まる秒数、下がる距離
const STARE_SEC = 3.5, FADE_SEC = 1.5, STARE_MAX = 9;           // 扉の向こうで見ている秒数、消える秒数、そこへ行くまでの最長
const SIDE_W = 0.62;        // 扉を通るあいだの、体の幅の倍率（横向き）
const GUIDE_AFTER = 12;     // 追われてからこの秒数たつか、閉まった扉に当たると、ミニマップでベーカリーの裏の扉がゆっくり点滅する
const STEP_R = 35;          // 足音が聞こえる距離（m）
const LB_IN = 0.3;          // レターボックス（js/letterbox.js）：バタンと同時に上下から入る秒数。足が止まる時間（MOVE_LOCK）が終わると引きはじめ、出てくる動き（CUT_SEC）の終わりに消えきる

// ---------- 場所 ----------
const OFFICE = { ...ROOM, x0: ROOM.x0 - 1 };                       // 事務所と、その扉
const inOffice = (x, z) => x >= OFFICE.x0 && x < OFFICE.x1 + 1 && z >= OFFICE.y0 && z < OFFICE.y1 + 1;
const BAKERY = [2, 18];
const STARE = { x: BAKERY[0] + .5, z: BAKERY[1] + .5 - 3.2 };     // 扉の向こう（バックヤード側）で立って見る所
const lockDoors = [];                                              // 追われている間だけ閉まる扉：立入禁止の扉、冷蔵庫の扉
for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) {
  const t = tileAt(x, y);
  if (t === 'K' || (t === 'P' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(x + dx, y + dy) === 'C'))) lockDoors.push([x, y]);
}

// ---------- 見た目 ----------
function artTex(rows) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.') return; g.fillStyle = NOSI_PAL[ch]; g.fillRect(x, y, 1, 1); }));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
const PX = 1.9 / 28;                                                // のっぺりと同じ1ドットの大きさ
const HEAD_W = NOSI.head[0].length * PX, HEAD_H = NOSI.head.length * PX, BODY_W = NOSI.body[0].length * PX, BODY_H = NOSI.body.length * PX;   // 頭 約0.82×0.68m、体 約2.04×2.18m（全高 約2.85m）
const LEAN_W = NOSI.lean[0].length * PX, LEAN_H = NOSI.lean.length * PX;
const texHead = artTex(NOSI.head), texBody = artTex(NOSI.body), texLean = artTex(NOSI.lean);
const mkMat = t => new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, transparent: true, alphaTest: 0.5 });
const mats = [mkMat(texHead), mkMat(texBody), mkMat(texLean)];
const plane = (w, h) => { const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); return g; };   // 足もと（頭は首）が原点
const leanMesh = new THREE.Mesh(plane(LEAN_W, LEAN_H), mats[2]); leanMesh.visible = false; scene.add(leanMesh);   // 扉をくぐる途中の1枚絵
const grp = new THREE.Group(); grp.visible = false; scene.add(grp);                                        // 立っている姿：体と、首で振る頭
const bodyMesh = new THREE.Mesh(plane(BODY_W, BODY_H), mats[1]); grp.add(bodyMesh);
const headPivot = new THREE.Group(); headPivot.position.y = BODY_H - 0.04; grp.add(headPivot);              // 首（体の上の真ん中）
const headMesh = new THREE.Mesh(plane(HEAD_W, HEAD_H), mats[0]); headPivot.add(headMesh);
const setOpacity = (o, at) => mats.forEach(m => { m.opacity = o; m.alphaTest = at; });
let leanOn = false;
// 首振り：ゆっくり左右に振り続ける。追跡中は少し大きく、速く（おすすめの値）
const SWAY = { idle: { sec: 3.4, tilt: 0.20, shift: 0.10 }, chase: { sec: 1.9, tilt: 0.40, shift: 0.22 } };
let swayPh = 0;
function sway(dt, chasing) {
  const c = chasing ? SWAY.chase : SWAY.idle;
  swayPh += dt / c.sec * Math.PI * 2;
  const s = Math.sin(swayPh);
  headPivot.rotation.z = -s * c.tilt; headPivot.position.x = s * c.shift;   // 首をかしげて、頭が横へずれる
}
// 開いた扉の奥（暗い戸口）と、食堂のうす明かり
const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.05), new THREE.MeshBasicMaterial({ color: 0x0a0806 }));
hole.visible = false; scene.add(hole);
const glow = new THREE.PointLight(0xffd2a0, 0, 7, 2); scene.add(glow);
// 閉まった扉の上の赤いランプ
const lamps = lockDoors.map(([x, y]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), new THREE.MeshBasicMaterial({ color: 0x401010 })); m.position.set(x + .5, 2.42, y + .5); scene.add(m); return m; });
// 字幕（音を消していても分かるように）
const sub = document.createElement('div'); sub.id = 'nosiSub';
sub.style.cssText = 'position:fixed;left:50%;bottom:15%;transform:translateX(-50%);color:#fff;text-shadow:0 0 6px #000,0 0 2px #000;font-weight:700;letter-spacing:.1em;opacity:0;transition:opacity .5s;pointer-events:none;z-index:5;white-space:nowrap;text-align:center';
document.body.appendChild(sub);
let capT = 0;
function caption(text, size, op = 1, hold = 0.25) {
  sub.textContent = text; sub.style.fontSize = size + 'px'; sub.style.transition = 'none'; sub.style.opacity = op; void sub.offsetWidth;   // いったん表示してから
  clearTimeout(capT); capT = setTimeout(() => { sub.style.transition = 'opacity 0.9s'; sub.style.opacity = 0; }, hold * 1000);   // ゆっくり消える
}

// ---------- 状態 ----------
// phase：idle → emerge（バタン〜出てくる〜バリケードをまたぐ）→ chase → stare（扉の向こうで見ている）→ fade → done
const N = { phase: 'idle', t: 0, x: 0, z: 0, y: 0, sp: SPEED, stun: 0, stepT: 0, run: -1, wasIn: false, chaseT: 0, guide: false, bump: {}, lean: 0 };
const dist = new Int16Array(W * D); let distFor = -1;
function setDoorOpen(open) {
  const s = shokudo; if (!s.mesh) return;
  // ちょうつがいは奥（z の小さい側）。開くと通路の側（x の大きい側）へ向く
  const a = open ? 1.35 : 0, hz = s.z - 0.45;
  s.mesh.rotation.y = -a; s.mesh.position.set(s.x + 0.03 + Math.sin(a) * 0.45, 1.025, hz + Math.cos(a) * 0.45);
  hole.visible = open; hole.position.set(s.x + 0.005, 1.025, s.z); hole.rotation.y = Math.PI / 2;
  glow.intensity = open ? 1.4 : 0; glow.position.set(s.x + 0.6, 1.8, s.z);
}
function setLocks(on) {
  for (const [x, y] of lockDoors) { if (on) tempLocked.add(x + ',' + y); else tempLocked.delete(x + ',' + y); }
  lamps.forEach(m => m.material.color.set(on ? 0xff2020 : 0x401010));
  resetPath();
}
function reset() {
  N.phase = 'idle'; N.t = 0; N.stun = 0; N.chaseT = 0; N.guide = false; N.bump = {}; N.run = G.startTime; N.wasIn = false;
  grp.visible = leanMesh.visible = false; setOpacity(1, 0.5); setDoorOpen(false); setLocks(false); if (G.clearRoutes) G.clearRoutes(); amidaClear(); N.hide = false; G.cutT = 0; G.lookT = 0; G.nosiChase = false; G.holdOpen = null; G.nosiGuide = false; N.lbOut = false; letterbox.clear();
}
function stop() { if (G.clearRoutes) G.clearRoutes(); if (amida.on) amidaLeave(OUT_SPOT); grp.visible = leanMesh.visible = false; N.phase = 'done'; setLocks(false); G.nosiChase = false; G.holdOpen = null; G.cutT = 0; G.lookT = 0; G.nosiGuide = false; setDoorOpen(false); letterbox.clear(); }

// 足音：低い「どすっ」と、床がきしむ雑音。近いほど大きい。字幕にも出す（近さと向き）
function step(heavy = 1) {
  const s = spatial(N.x, N.z, STEP_R), d = Math.hypot(N.x - p.x, N.z - p.z);
  tone({ freq: 62, type: 'sine', dur: 0.32, vol: (0.06 + 0.5 * s.vol) * heavy, slide: 0.55, pan: s.pan });
  burst({ vol: (0.03 + 0.25 * s.vol) * heavy, pan: s.pan, freq: 140, q: 0.7, dur: 0.22, type: 'lowpass' });
  if (G.state !== 'play') return;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), dx = N.x - p.x, dz = N.z - p.z, l = Math.hypot(dx, dz) || 1;
  const dot = (fx * dx + fz * dz) / l, cr = (fx * dz - fz * dx) / l;
  const arrow = dot > 0.7 ? '↑' : dot < -0.5 ? '↓' : cr > 0 ? '→' : '←';   // 向きは小さな矢印だけ。近さは字の大きさと濃さで表す（距離の言葉は出さない）
  const k = Math.max(0, 1 - d / 22);                                          // 22m 以内で、近いほど 1
  caption(`のし……　のし……${arrow}`, Math.round(13 + 36 * k * k), 0.45 + 0.55 * k);
}

function trigger() {
  // 2026-12-21：食堂から出てくる代わりに、赤く暗転して「異界のあみだ」（js/amida.js）へ飛ばされる。のしのしさまは後ろの床から浮かび上がる
  G.room.nosi = 0; N.phase = 'emerge'; N.t = 0; G.cutT = MOVE_LOCK; G.lookT = 0;
  N.y = 0; N.lean = 0; N.hide = true; setLean(false); setOpacity(1, 0.5);
  G.nosiChase = true; setLocks(true);   // 出てきた時から：ほかのバックヤードの怪異は消え、売場への扉はベーカリーの裏だけになる
  if (G.calmRooms) G.calmRooms();      // ブレーカーを落とし、崩れた段ボールをどける（js/rooms.js）
  thud(0.9); burst({ vol: 0.5, freq: 400, q: 0.5, dur: 0.25, type: 'lowpass' }); tone({ freq: 95, type: 'square', dur: 0.12, vol: 0.12, slide: 0.5 });
  caption('バタン！（右の方で、扉が開いた）', 26, 1, 1.4); N.sp = SPEED;
  letterbox.show(LB_IN); N.lbOut = false;   // バタンと同時に、上下の黒い枠
  veilFade(VEIL_IN, VEIL_OUT, () => { amidaEnter(); const sp = spawnSpot(); N.x = sp.x; N.z = sp.z; });   // 赤く暗転して、異界へ
}
function setLean(on) { leanOn = on; }
function startChase() {
  N.phase = 'chase'; N.chaseT = 0;
  toast('ガチャン、ガチャン……どこかの扉に、鍵がかかる音がした');
}

function updateNosi(dt, frozen) {
  if (N.run !== G.startTime) reset();
  if (N.phase === 'done') return;
  if (!G.monsterOn || G.tourMode) { if (N.phase !== 'idle') stop(); return; }   // 怪異 OFF／見学モード：出ない（途中で切ったら消える）
  if (G.state === 'wait') { grp.visible = leanMesh.visible = false; if (letterbox.on) letterbox.clear(); return; }
  const cx = Math.floor(p.x), cz = Math.floor(p.z), preg = regionAt(cx, cz);
  if (N.phase === 'idle') {
    const inO = inOffice(p.x, p.z);
    if (G.state === 'play' && N.wasIn && !inO && preg === BACK && G.room && G.room.nosi && (G.keys.has('old') || G.keys.has('pharm'))) trigger();
    N.wasIn = inO;
    if (N.phase === 'idle') return;
  }
  if (G.state !== 'play' && G.state !== 'carried') { if (letterbox.on) letterbox.clear(); return; }   // 捕まった・脱出・開始画面：枠を残さない
  N.t += dt; G.nosiZ = N.z;
  if (N.phase === 'emerge') {
    if (G.cutT > 0) G.cutT = Math.max(0, G.cutT - dt);
    if (!N.lbOut && N.t >= MOVE_LOCK) { N.lbOut = true; letterbox.hide(Math.max(0.1, CUT_SEC - N.t)); }   // 操作が戻ったら枠を引く（CUT_SEC で消えきる）
    // 異界に入ったあと：CUT_SEC から GRACE_SEC かけて、後ろの床から浮かび上がる。そのあと追ってくる
    const t = N.t, tEnd = CUT_SEC + GRACE_SEC;
    if (amida.on) {
      const sp = spawnSpot(); N.x = sp.x; N.z = sp.z;
      const k = Math.max(0, Math.min(1, (t - CUT_SEC) / GRACE_SEC)), e = k * k * (3 - 2 * k);
      N.hide = t < CUT_SEC; N.y = -(BODY_H + HEAD_H) * (1 - e);
      if (t >= tEnd) { N.y = 0; startChase(); }
      N.stepT -= dt; if (t > CUT_SEC && N.stepT <= 0) { step(0.8); N.stepT = 0.75; }
    }
  } else if (N.phase === 'chase') {
    if (amida.on && atExit()) {
      // 奥の扉をくぐった：赤く暗転して、ベーカリーの裏の扉から売場へ。のしのしさまは扉の向こう（バックヤード側）で見ている
      N.phase = 'stare'; N.t = 0; N.stareT = 0; G.nosiChase = false; setLocks(false); G.holdOpen = BAKERY.join(','); N.hide = true;
      veilFade(EXIT_IN, EXIT_OUT, () => { amidaLeave(OUT_SPOT); N.x = STARE.x; N.z = STARE.z; N.y = 0; N.hide = false; toast('扉の向こうで、のしのしさまが、じっとこちらを見ている……'); });
    } else if (!amida.on && preg === STORE) { N.phase = 'stare'; N.t = 0; G.nosiChase = false; setLocks(false); G.holdOpen = BAKERY.join(','); toast('扉の向こうで、のしのしさまが、じっとこちらを見ている……'); }
    else if (!frozen) {
      N.chaseT += dt;
      let moving = true;
      const okAt = (x, z) => amida.on ? ikaiCell(...ikaiToCell(x, z)) !== 1 : regionAt(Math.floor(x), Math.floor(z)) === BACK && tileAt(Math.floor(x), Math.floor(z)) !== '#';
      if (N.stun > 0) {
        N.stun -= dt; moving = false; N.y = 0;
        if (N.stun > STUN_SEC - 0.6) { const l = Math.hypot(N.x - p.x, N.z - p.z) || 1, nx = N.x + (N.x - p.x) / l * BACKOFF / 0.6 * dt, nz = N.z + (N.z - p.z) / l * BACKOFF / 0.6 * dt; if (okAt(nx, nz)) { N.x = nx; N.z = nz; } }
      } else if (Math.hypot(p.x - N.x, p.z - N.z) < HIT_R && G.safeT > 0) moving = false;   // 触れたばかりで当たらない間は、重ならないように止まる
      else if (amida.on) {
        // 異界の中：間の壁も通る道で追う。離れるほど速い（道のりの歩数＝m）。間の壁は CLIMB_SEC かけて乗りこえる
        const s2 = chaseStep(N.x, N.z);
        const want = s2.steps > FAR ? SPEED_FAR : s2.steps > MID ? SPEED_MID : SPEED;
        N.sp += Math.max(-ACCEL * dt, Math.min(ACCEL * dt, want - N.sp));
        if (s2.fallen && Math.hypot(OX_C(s2) - N.x, OZ_C(s2) - N.z) < 1.15) {
          // 倒れた段ボールの前：CLEAR_SEC かけてどける（体をゆすって、ガサガサ鳴る）
          N.clearT = (N.clearT || 0) + dt; moving = false; N.y = Math.abs(Math.sin(N.clearT * 9)) * 0.08;
          if ((N.clearT % 0.6) < dt) burst({ vol: 0.2, freq: 300 + Math.random() * 300, q: 0.7, dur: 0.15 });
          if (N.clearT >= CLEAR_SEC) { clearFallen(s2.fallen); N.clearT = 0; }
        } else {
          N.clearT = 0;
          if (s2.climb) { N.climbT = (N.climbT || 0) + dt; N.y = Math.abs(Math.sin(Math.min(1, N.climbT / (CLIMB_SEC * 2)) * Math.PI)) * 0.6; } else { N.climbT = 0; N.y = 0; }
          stepTo(N, s2.tx, s2.tz, s2.climb ? 1 / CLIMB_SEC : N.sp, dt);
        }
      } else if (preg === BACK) {   // 異界を作れなかったとき（まずない）：バックヤードの通路で追う
        if (distFor !== cx + cz * W) { bfsFrom(cx, cz, BACK, dist); distFor = cx + cz * W; }
        const s = nextStep(dist, N.x, N.z);
        if (s) stepTo(N, s[0], s[1], N.sp, dt); else stepTo(N, p.x, p.z, N.sp, dt);
      } else moving = false;
      const d = Math.hypot(p.x - N.x, p.z - N.z);
      if (N.stun <= 0 && d < HIT_R && hurt(DAMAGE, 'のしのしさまに触れられた')) N.stun = STUN_SEC;
      N.stepT -= dt; if (moving && N.stepT <= 0) { step(1); N.stepT = 0.55; }
    }
    // 閉まった扉に近づいたら知らせる（初見で詰まらないように。ベーカリーの裏の扉をミニマップで点滅させる）
    for (const [x, y] of lockDoors) {
      const k = x + ',' + y;
      if (Math.hypot(p.x - x - .5, p.z - y - .5) < 1.4 && !(N.bump[k] > performance.now())) {
        N.bump[k] = performance.now() + 4000; G.nosiGuide = true;
        burst({ vol: 0.3, freq: 300, q: 1, dur: 0.12 }); burst({ vol: 0.3, freq: 300, q: 1, dur: 0.12, at: 0.15 });
        toast(tileAt(x, y) === 'K' ? '開かない！　向こうから押さえられているみたいだ……ほかに売場へ出られる扉は？' : '冷蔵庫の扉が、開かない！');
      }
    }
  } else if (N.phase === 'stare') {
    // 扉の向こう（バックヤード側）の、扉から少し離れた所まで来て、じっと見る。来られなければ、その場で
    if (!frozen) {
      if (preg === BACK) { stop(); return; }   // また戻ってきた：もう出てこない
      const l = Math.hypot(STARE.x - N.x, STARE.z - N.z);
      if (l > 0.05 && N.t < STARE_MAX) {
        if (distFor !== -2) { bfsFrom(Math.floor(STARE.x), Math.floor(STARE.z), BACK, dist); distFor = -2; }
        const s = nextStep(dist, N.x, N.z); if (s) stepTo(N, s[0], s[1], SPEED, dt); else stepTo(N, STARE.x, STARE.z, SPEED * 0.5, dt);
        N.stepT -= dt; if (N.stepT <= 0) { step(0.7); N.stepT = 0.55; }
        N.stareT = 0;
      } else if ((N.stareT = (N.stareT || 0) + dt) > STARE_SEC) { N.phase = 'fade'; N.t = 0; G.holdOpen = null; }
    }
  } else if (N.phase === 'fade') {
    setOpacity(Math.max(0, 1 - N.t / FADE_SEC), 0.02);
    if (N.t >= FADE_SEC) { stop(); return; }
  }
  // 姿：板はいつもプレイヤーを向く。歩くと重く上下に揺れる
  const walking = N.phase === 'chase' && N.stun <= 0 && !frozen;
  const wob = walking ? Math.abs(Math.sin(N.t * Math.PI / 0.55)) * 0.06 : 0, face = Math.atan2(p.x - N.x, p.z - N.z);
  for (const m of [grp, leanMesh]) { m.position.set(N.x, N.y + wob, N.z); m.rotation.y = face; }
  grp.visible = !leanOn && !N.hide; leanMesh.visible = leanOn && !N.hide;
  // 扉を通るあいだは横向きで肩をすぼめる（幅 SIDE_W 倍）。通りぬけたら、0.8秒かけて正面に向き直る（まろ：最初に食堂から出てくるときぐらい横にしてよい）
  const turn = N.phase === 'emerge' ? Math.max(0, Math.min(1, (N.t - CUT_SEC) / 0.8)) : 1, sk = SIDE_W + (1 - SIDE_W) * turn * turn * (3 - 2 * turn);
  leanMesh.scale.x = SIDE_W; grp.scale.x = sk;
  sway(dt, N.phase === 'chase');
  // 近くを歩くと、画面が少し揺れる
  const d = Math.hypot(p.x - N.x, p.z - N.z);
  if ((N.phase === 'chase' || N.phase === 'stare') && d < 8) camera.position.y += Math.sin(performance.now() / 45) * 0.012 * (1 - d / 8);
}
const nosi = N;
export { nosi, updateNosi, trigger as triggerNosi, stop as stopNosi, SPEED as NOSI_SPEED, CUT_SEC, GRACE_SEC as NOSI_GRACE, lockDoors, BAKERY };
