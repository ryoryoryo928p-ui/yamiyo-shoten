// ニコニコさん（店内）：背が高く、顔に白いニコちゃんマークが貼りついている。ずっとこちらを見ている。動かない
// - さえぎる物がなく20m以内にいると、視線をゆっくり引っぱられる（毎秒0.3ラジアンまで。自分で見回せば逆らえる）。歩く速さが2割落ちる
// - 棚などで視線が切れて2秒たつと、別の場所へワープする（店内の床、歩いて15マス以上離れていて、見えていない所）
// - ダメージはない
import * as THREE from '../vendor/three.module.js';
import { STORE, W } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { hasLOS } from './monster.js';
import { artTex } from './art.js';
import { spatial, tone } from './sound.js';
import { bfsFrom, randomFloor } from './grid.js';

const RANGE = 20, PULL = 0.3, SLOW = 0.8, WARP_AFTER = 2, WARP_MIN = 15, TALL = 2.4;
// 仮のドット絵（10×24）：黒い服の背の高い人。顔に白いニコちゃんマーク
const C = { k: '#151518', K: '#26262c', w: '#f4f4ee', e: '#151518', s: '#cfc2b4' };
const ART = [
  '...kkkk...', '..kwwwwk..', '.kwwwwwwk.', '.kwewwewk.', '.kwwwwwwk.', '.kwewwewk.', '.kwweewwk.', '..kwwwwk..', '...kkkk...',
  '..KKKKKK..', '.KKKKKKKK.', '.KKKKKKKK.', 'sKKKKKKKKs', 'sKKKKKKKKs', '.KKKKKKKK.', '.KKKKKKKK.', '.KKKKKKKK.',
  '..KKKKKK..', '..KK..KK..', '..KK..KK..', '..KK..KK..', '..KK..KK..', '..kk..kk..', '.kkk..kkk.'];
const tex = artTex(ART, C);
const mat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.18, transparent: true, alphaTest: 0.5 });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(TALL * 10 / 24, TALL), mat);
mesh.visible = false; scene.add(mesh);
const N = { on: false, x: 0, z: 0, sees: false, lostT: 0, seen: false, humT: 0 };

function warp(minSteps) {
  const d = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const far = (x, y) => d[x + y * W] >= minSteps;
  const c = randomFloor(STORE, (x, y) => far(x, y) && !hasLOS(p.x, p.z, x + .5, y + .5)) || randomFloor(STORE, far);
  if (!c) return false;
  Object.assign(N, { x: c[0] + .5, z: c[1] + .5, sees: false, lostT: 0, seen: false });
  return true;
}
function placeNico(on) { N.on = on; mesh.visible = false; G.slow = 1; if (on && !warp(25)) N.on = false; }
function updateNico(dt) {
  mesh.visible = N.on && G.state !== 'wait'; G.slow = 1; if (!mesh.visible) return;
  if (G.state === 'play') {
    const d = Math.hypot(p.x - N.x, p.z - N.z);
    N.sees = d < RANGE && hasLOS(p.x, p.z, N.x, N.z);
    if (N.sees) {
      N.seen = true; N.lostT = 0; G.slow = SLOW;
      // 視線を引っぱる（いちばん近い回り方で、少しずつ）
      const want = Math.atan2(-(N.x - p.x), -(N.z - p.z));
      let diff = want - p.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.yaw += Math.sign(diff) * Math.min(Math.abs(diff), PULL * dt);
      // 低いうなり（近いほど大きい）
      N.humT -= dt; if (N.humT <= 0) { const s = spatial(N.x, N.z, RANGE); tone({ freq: 70, type: 'sine', dur: 1.3, vol: 0.05 + 0.08 * s.vol, pan: s.pan }); N.humT = 1.2; }
    } else if (N.seen) {
      N.lostT += dt; if (N.lostT >= WARP_AFTER) warp(WARP_MIN);
    }
  }
  mesh.position.set(N.x, TALL / 2, N.z); mesh.rotation.y = Math.atan2(p.x - N.x, p.z - N.z);
}
function hideNico() { mesh.visible = false; G.slow = 1; }
export { N as nico, placeNico, updateNico, hideNico };
