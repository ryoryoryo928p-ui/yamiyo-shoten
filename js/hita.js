// ヒタヒタさん（段階5）：演出役で、害はない。長い髪で顔が見えない、裸足の怪異（答え24）
// - 60〜120秒ごとに、10〜20秒くらい出る。店内とバックヤードの両方（領域に縛られない。物も通り抜ける）
// - 主人公の真後ろで足音だけがする。近づく → 止まる → 遠ざかる
// - 振り返ると姿が見える（ゆっくり真後ろへ回りこむので、すばやく振り返ると見える）
import * as THREE from '../vendor/three.module.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { artTex } from './art.js';
import { burst, spatial } from './sound.js';

const GAP_MIN = 60, GAP_MAX = 120, DUR_MIN = 10, DUR_MAX = 20;
const FAR = 6, NEAR = 1.6, TURN = 0.7;   // 遠い／近い距離（m）、真後ろへ回りこむ速さ（ラジアン/秒）

// ---------- 仮のドット絵（10×22）：長い黒髪で顔が見えない、白い服、裸足 ----------
const ART = [
  '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhwwwwhhh',
  'hhwwwwwwhh', 'hhwwwwwwhh', 'h.wwwwww.h', 'h.wwwwww.h', 's.wwwwww.s', '..wwwwww..', '..wwwwww..', '..wwwwww..',
  '..wwwwww..', '...ssss...', '...s..s...', '...s..s...', '...s..s...', '..ss..ss..'];
const mat = new THREE.MeshLambertMaterial({ map: artTex(ART, { h: '#0b0909', w: '#cfcac0', s: '#d9c7b8' }), transparent: true, alphaTest: 0.5 });
mat.emissiveMap = mat.map; mat.emissive = new THREE.Color(0xffffff); mat.emissiveIntensity = 0.15;
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.75), mat);
mesh.visible = false; scene.add(mesh);

const H_ = { state: 'off', wait: 0, t: 0, dur: 0, ang: 0, d: FAR, stepT: 0, foot: 0 };
const rnd = (a, b) => a + Math.random() * (b - a);
function resetHita() { Object.assign(H_, { state: 'off', wait: rnd(GAP_MIN, GAP_MAX), t: 0 }); mesh.visible = false; }
function updateHita(dt) {
  if (G.state !== 'play') { mesh.visible = H_.state === 'on' && G.state !== 'wait'; return; }
  if (H_.state === 'off') {
    H_.wait -= dt; mesh.visible = false;
    if (H_.wait <= 0) Object.assign(H_, { state: 'on', t: 0, dur: rnd(DUR_MIN, DUR_MAX), ang: p.yaw, d: FAR });
    return;
  }
  H_.t += dt; const f = H_.t / H_.dur;
  // 近づく（前半）→ 止まる（中ごろ）→ 遠ざかる（後半）
  const target = f < 0.4 ? NEAR + (FAR - NEAR) * (1 - f / 0.4) : f < 0.65 ? NEAR : NEAR + (FAR - NEAR) * ((f - 0.65) / 0.35);
  H_.d += (target - H_.d) * Math.min(1, dt * 2);
  let da = p.yaw - H_.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
  H_.ang += Math.max(-TURN * dt, Math.min(TURN * dt, da));
  const x = p.x + Math.sin(H_.ang) * H_.d, z = p.z + Math.cos(H_.ang) * H_.d;   // 真後ろ（前は -sin, -cos）
  mesh.position.set(x, 0.875, z); mesh.rotation.y = Math.atan2(p.x - x, p.z - z); mesh.visible = true;
  // ヒタ……ヒタ……（止まっている間は鳴らない）
  const moving = f < 0.4 || f > 0.65;
  H_.stepT -= dt;
  if (moving && H_.stepT <= 0) { const s = spatial(x, z, 9); burst({ vol: 0.22 * Math.max(0.15, s.vol), pan: s.pan * 0.3, freq: 700 + (H_.foot ^= 1) * 120, q: 1.2, dur: 0.07, type: 'lowpass' }); H_.stepT = 0.55; }
  if (H_.t >= H_.dur) { H_.state = 'off'; H_.wait = rnd(GAP_MIN, GAP_MAX); mesh.visible = false; }
}
function hideHita() { mesh.visible = false; }
export { H_ as hita, resetHita, updateHita, hideHita, mat as hitaMat };
