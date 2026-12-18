// ネジネジくん（店内）：頭が中心に向かって捻れている男の子
// 見つけると、その場で約3秒、手足をバタバタ → まっすぐ突っ込む（止まらず、曲がらない）。壁や物に当たったら6秒止まる（2026-12-18 まろの変更。前は30秒）
// 案：見つける距離8m、突っ込む速さ秒速7m、当たったら体力-1
import * as THREE from '../vendor/three.module.js';
import { STORE, W, isSolid, regionAt, blockedAt } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { hurt } from './shop.js';
import { hasLOS } from './monster.js';
import { artTex } from './art.js';
import { spatial, burst, thud } from './sound.js';
import { bfsFrom, wander, randomFloor, GIVEUP_SEC } from './grid.js';

const SEE = 8, FLAIL_SEC = 3, SPEED = 7, STUN_SEC = 6, WALK = 1.1, DAMAGE = 1, HIT_R = 0.7;
// 仮のドット絵（12×18）：渦を巻く頭。A/B は手足の位置ちがい（バタバタ）
const HEAD = ['...kkkkkk...', '..kssssssk..', '.kssskkssk..'.replace('k..', 'sk.'), '.kskkssksk..'.replace('k..', 'sk.'), '.ksskksksk..'.replace('k..', 'sk.'), '..kssssssk..', '...kkskkk...'];
const BODY_A = ['....bbbb....', 's..bbbbbb..s', '.sbbbbbbbbs.', '...bbbbbb...', '...bbbbbb...', '...nn..nn...', '..nn....nn..', '..n......n..', '.dd......dd.', '............', '............'];
const BODY_B = ['....bbbb....', '...bbbbbb...', '..sbbbbbbs..', '.s.bbbbbb.s.', 's..bbbbbb..s', '....nnnn....', '....n..n....', '....n..n....', '...dd..dd...', '............', '............'];
const C = { k: '#2a1a12', s: '#e3c2a5', b: '#3a5f8a', n: '#2d2d3a', d: '#1a1a1a' };
const tex = { a: artTex([...HEAD, ...BODY_A], C), b: artTex([...HEAD, ...BODY_B], C) };
const mat = new THREE.MeshLambertMaterial({ map: tex.a, emissiveMap: tex.a, emissive: 0xffffff, emissiveIntensity: 0.2, transparent: true, alphaTest: 0.5 });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.15), mat);
mesh.visible = false; scene.add(mesh);
const N = { on: false, state: 'walk', x: 0, z: 0, t: 0, vx: 0, vz: 0, dx: 1, dy: 0, tx: undefined, tz: undefined, hit: false, sndT: 0 };
const setTex = k => { if (mat.map !== tex[k]) { mat.map = mat.emissiveMap = tex[k]; mat.needsUpdate = true; } };

function placeNeji(on) {
  N.on = on; mesh.visible = false; if (!on) return;
  const dist = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const c = randomFloor(STORE, (x, y) => dist[x + y * W] >= 25);
  if (!c) { N.on = false; return; }
  Object.assign(N, { state: 'walk', x: c[0] + .5, z: c[1] + .5, t: 0, tx: undefined, giveup: 0 });
}
function updateNeji(dt) {
  mesh.visible = N.on && G.state !== 'wait'; if (!mesh.visible) return;
  const play = G.state === 'play', d = Math.hypot(p.x - N.x, p.z - N.z), t = performance.now() / 1000;
  if (play) {
    if (N.state === 'walk') {
      wander(N, STORE, WALK, dt, 0.35); setTex('a');
      N.giveup = Math.max(0, (N.giveup || 0) - dt);   // 当てたあとは、しばらく見つけない（どこかへ行く）
      if (N.giveup <= 0 && d < SEE && hasLOS(N.x, N.z, p.x, p.z)) { N.state = 'flail'; N.t = 0; }
    } else if (N.state === 'flail') {
      N.t += dt; setTex(Math.sin(t * 22) > 0 ? 'a' : 'b');
      N.sndT -= dt; if (N.sndT <= 0) { const s = spatial(N.x, N.z, 14); burst({ vol: 0.25 * s.vol, pan: s.pan, freq: 500 + Math.random() * 300, q: 1, dur: 0.06 }); N.sndT = 0.09; }
      if (N.t >= FLAIL_SEC) {   // 向きはここで決まって、もう曲がらない
        const l = Math.hypot(p.x - N.x, p.z - N.z) || 1; N.vx = (p.x - N.x) / l; N.vz = (p.z - N.z) / l; N.state = 'charge'; N.hit = false;
      }
    } else if (N.state === 'charge') {
      setTex(Math.sin(t * 30) > 0 ? 'a' : 'b');
      const nx = N.x + N.vx * SPEED * dt, nz = N.z + N.vz * SPEED * dt;
      const gx = Math.floor(nx + N.vx * 0.25), gz = Math.floor(nz + N.vz * 0.25);
      if (isSolid(gx, gz) || regionAt(gx, gz) !== STORE || blockedAt(nx + N.vx * 0.2, nz + N.vz * 0.2)) { N.state = 'stun'; N.t = 0; thud(0.6 * spatial(N.x, N.z, 20).vol + 0.05); }
      else { N.x = nx; N.z = nz; }
      if (!N.hit && d < HIT_R) { N.hit = true; if (hurt(DAMAGE, 'ネジネジくんが突っ込んできた')) N.giveup = STUN_SEC + GIVEUP_SEC; }
      N.sndT -= dt; if (N.sndT <= 0) { const s = spatial(N.x, N.z, 16); burst({ vol: 0.3 * s.vol, pan: s.pan, freq: 300, q: 0.8, dur: 0.05, type: 'lowpass' }); N.sndT = 0.12; }
    } else if (N.state === 'stun') {
      N.t += dt; setTex('a');
      if (N.t >= STUN_SEC) { N.state = 'walk'; N.tx = undefined; N.x = Math.floor(N.x) + .5; N.z = Math.floor(N.z) + .5; }
    }
  }
  mesh.position.set(N.x, 0.58 - (N.state === 'stun' ? 0.12 : 0), N.z);
  mesh.rotation.set(0, Math.atan2(p.x - N.x, p.z - N.z), N.state === 'stun' ? 0.35 : 0);
}
function hideNeji() { mesh.visible = false; }
export { N as neji, placeNeji, updateNeji, hideNeji };
