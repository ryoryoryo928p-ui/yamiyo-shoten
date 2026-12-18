// ぽつぽつさん（店内）：天井を這って、蛍光灯を順番に消していく。自分ではダメージを与えない
// - 20秒ごとに1本、近くの蛍光灯を消す。消えたままにできるのは最大8本（それ以上は、古い順に戻る）
// - 消えた蛍光灯の下（半径3m以内）にいる間、懐中電灯の電池の減りが1.5倍
// - 懐中電灯の光を0.5秒当てると逃げる（カサカサさんと同じ）。当て始めてから逃げるまで、天井で影がずるっと動いて「カサッ」と鳴る
// - 逃がすと、逃げた場所から半径6m以内の消えた灯りが戻る。60秒たつと、別の場所でまた出てくる
// - 店内の怪異とは別枠で、30%の確率でいっしょに出る。「停電の夜」には出ない（player.js）
import * as THREE from '../vendor/three.module.js';
import { H, EYE, STORE, lightsOn, regionAt, tileAt } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { artTex } from './art.js';
import { spatial, burst, tone } from './sound.js';
import { setTubeLit } from './lights.js';

const OFF_EVERY = 20, OFF_MAX = 8, DRAIN_R = 3, DRAIN_MUL = 1.5, LIGHT_SEC = 0.5, RELIGHT_R = 6, RESPAWN = 60, SPEED = 0.8;
const CEIL = H - 0.08;
// 仮のドット絵（14×6）：天井に張りつく、黒い細長い影。目だけ白い
const ART = ['..kkkkkkkkkk..', '.kkkkkkkkkkkk.', 'kkKkkwkkwkkKkk', 'kkkkkkkkkkkkkk', '.k.kk.kk.kk.k.', 'k..k..k..k..k.'];
const tex = artTex(ART, { k: '#0d0b0e', K: '#1d1a20', w: '#cfd2d8' });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.55), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
mesh.rotation.x = Math.PI / 2; mesh.visible = false; scene.add(mesh);

const storeLights = lightsOn.filter(l => l.mode === 'on' && l.tube !== undefined && regionAt(l.x, l.y) === STORE);
const S = { on: false, state: 'gone', x: 0, z: 0, target: null, offT: 0, lightT: 0, t: 0, respawn: 0, offs: [], sndT: 0, vx: 0, vz: 0, yaw: 0 };
const lx = l => l.x + .5, lz = l => l.y + .5;
// 天井にいるので、棚はさえぎらない（壁だけがさえぎる）。向きの角度はカサカサさんと同じ
const fwd = new THREE.Vector3();
function lit(x, y, z) {
  if (!G.flashOn) return false;
  camera.getWorldDirection(fwd);
  const dx = x - p.x, dy = y - EYE, dz = z - p.z, d = Math.hypot(dx, dy, dz);
  if (d > 14 || d < 0.01 || (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d < Math.cos(0.42)) return false;
  const n = Math.ceil(Math.hypot(dx, dz) / 0.25);
  for (let i = 1; i < n; i++) { const t = i / n; if (tileAt(Math.floor(p.x + dx * t), Math.floor(p.z + dz * t)) === '#') return false; }
  return true;
}

function relightAll() { for (const l of S.offs) setTubeLit(l, true); S.offs = []; }
function pickTarget() {
  const c = storeLights.filter(l => !l.off).map(l => [Math.hypot(lx(l) - S.x, lz(l) - S.z), l]).sort((a, b) => a[0] - b[0]).slice(0, 5);
  S.target = c.length ? c[Math.floor(Math.random() * c.length)][1] : null;
}
// 出す場所：プレイヤーから20m以上はなれた、店内の灯り
function appear() {
  const c = storeLights.filter(l => Math.hypot(lx(l) - p.x, lz(l) - p.z) >= 20);
  const l = (c.length ? c : storeLights)[Math.floor(Math.random() * (c.length || storeLights.length))];
  if (!l) { S.state = 'gone'; return; }
  Object.assign(S, { state: 'crawl', x: lx(l), z: lz(l), offT: 0, lightT: 0, t: 0 }); pickTarget();
}
function placePotsu(on) {
  relightAll(); S.on = on; mesh.visible = false; G.batDrain = 1; S.state = 'gone';
  if (on) appear();
}
function turnOff(l) {
  setTubeLit(l, false); S.offs.push(l);
  if (S.offs.length > OFF_MAX) setTubeLit(S.offs.shift(), true);
  const s = spatial(lx(l), lz(l), 20); tone({ freq: 900, type: 'square', dur: 0.06, vol: 0.12 * s.vol, slide: 0.4, pan: s.pan });   // ぽつっ
  burst({ vol: 0.12 * s.vol, pan: s.pan, freq: 3000, q: 2, dur: 0.05 });
}
function updatePotsu(dt) {
  if (!S.on) { mesh.visible = false; G.batDrain = 1; return; }
  // 電池の減り：消えた灯りの下にいるか
  G.batDrain = regionAt(Math.floor(p.x), Math.floor(p.z)) === STORE && S.offs.some(l => Math.hypot(lx(l) - p.x, lz(l) - p.z) < DRAIN_R) ? DRAIN_MUL : 1;
  mesh.visible = S.state !== 'gone' && G.state !== 'wait';
  if (G.state === 'play') {
    if (S.state === 'gone') { S.respawn -= dt; if (S.respawn <= 0) appear(); }
    else if (S.state === 'crawl') {
      // 光を当てられている間：天井で影がずるっと動いて、カサッと鳴る
      if (lit(S.x, CEIL, S.z)) {
        S.lightT += dt;
        S.sndT -= dt; if (S.sndT <= 0) { const s = spatial(S.x, S.z, 14); burst({ vol: 0.3 * s.vol, pan: s.pan, freq: 2600 + Math.random() * 1500, q: 1.2, dur: 0.05 }); S.sndT = 0.12; }
        if (S.lightT >= LIGHT_SEC) {
          // 逃げる：近くの消えた灯りを戻す
          const back = S.offs.filter(l => Math.hypot(lx(l) - S.x, lz(l) - S.z) < RELIGHT_R);
          back.forEach(l => setTubeLit(l, true)); S.offs = S.offs.filter(l => !back.includes(l));
          const a = Math.atan2(S.z - p.z, S.x - p.x); S.vx = Math.cos(a) * 5; S.vz = Math.sin(a) * 5;
          S.state = 'flee'; S.t = 0; burst({ vol: 0.35, freq: 2200, q: 0.8, dur: 0.3 });
        }
      } else S.lightT = Math.max(0, S.lightT - dt * 0.5);
      // 灯りへ這っていって、20秒ごとに消す
      S.offT += dt;
      if (!S.target || S.target.off) pickTarget();
      if (S.target) {
        const tx = lx(S.target), tz = lz(S.target), d = Math.hypot(tx - S.x, tz - S.z);
        if (d > 0.05) { const st = Math.min(d, SPEED * dt); S.x += (tx - S.x) / d * st; S.z += (tz - S.z) / d * st; S.yaw = Math.atan2(tx - S.x, tz - S.z); }
        else if (S.offT >= OFF_EVERY) { turnOff(S.target); S.offT = 0; pickTarget(); }
      }
    } else if (S.state === 'flee') {
      S.t += dt; S.x += S.vx * dt; S.z += S.vz * dt;
      if (S.t > 1.2) { S.state = 'gone'; S.respawn = RESPAWN; }
    }
  }
  const wig = S.lightT > 0 && S.state === 'crawl' ? Math.sin(performance.now() / 30) * 0.06 : 0;   // ずるっと動く
  mesh.position.set(S.x + wig, CEIL, S.z + wig * 0.5); mesh.rotation.z = S.yaw;
  mesh.material.opacity = S.state === 'flee' ? Math.max(0, 1 - S.t / 1.2) : 1;
}
function hidePotsu() { mesh.visible = false; G.batDrain = 1; }
export { S as potsu, placePotsu, updatePotsu, hidePotsu };
