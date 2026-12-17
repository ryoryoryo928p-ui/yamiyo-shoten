// びゅんびゅんさま（店内）：腰の曲がった老夫婦が、カートを押して売り場を素早く駆け回る
// 追いかけてはこない。当たると体力-1（当たり判定は2人とカートをまとめて1つ：案）。キャスターの音で通り道が分かる（15m先から：案）
import * as THREE from '../vendor/three.module.js';
import { STORE, W } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { hurt } from './shop.js';
import { artTex } from './art.js';
import { spatial, burst } from './sound.js';
import { bfsFrom, wander, randomFloor, GIVEUP_SEC } from './grid.js';

const SPEED = 6, DAMAGE = 1, HIT_R = 0.75, HEAR = 15;
// 仮のドット絵（24×14）：腰の曲がったおじいさんとおばあさん、まん中にカート
const ART = [
  '.ww..................gg.', 'wsss...............gsss.', 'wses...kkkkkkkkk...gses.', '.ss....k.k.k.k.k...ss...',
  '.bbb...kkkkkkkkk..pppp..', 'bbbbbb.k.k.k.k.kkpppppp.', '.bbbbbkkkkkkkkkk.ppppp..', '..bbbb.kkkkkkkkk..pppp..',
  '..bbb..k.k.k.k.k...ppp..', '..n.n..kkkkkkkkk...n.n..', '..n.n...k.....k....n.n..', '..n.n...k.....k....n.n..',
  '.dd.dd.oo.....oo..dd.dd.', '........................'];
const tex = artTex(ART, { w: '#d9d9d9', g: '#cfcfcf', s: '#d8b89a', e: '#2b1d14', b: '#5c4a3a', p: '#7a5a78', n: '#3b3b3b', d: '#1e1e1e', k: '#9aa3ad', o: '#222' });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.15), new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.2, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
mesh.visible = false; scene.add(mesh);
const B = { on: false, x: 0, z: 0, dx: 1, dy: 0, tx: undefined, tz: undefined, sndT: 0 };

function placeByun(on) {
  B.on = on; mesh.visible = false; if (!on) return;
  const dist = bfsFrom(Math.floor(p.x), Math.floor(p.z), STORE);
  const c = randomFloor(STORE, (x, y) => dist[x + y * W] >= 25 || dist[x + y * W] < 0);
  if (!c) { B.on = false; return; }
  Object.assign(B, { x: c[0] + .5, z: c[1] + .5, tx: undefined, dx: 1, dy: 0, giveup: 0 });
}
function updateByun(dt) {
  mesh.visible = B.on && G.state !== 'wait'; if (!mesh.visible) return;
  if (G.state === 'play') {
    wander(B, STORE, SPEED, dt, 0.3);
    B.giveup = Math.max(0, (B.giveup || 0) - dt);
    // 当てたら向きを変えて走り去る。しばらくは当たらない
    if (B.giveup <= 0 && Math.hypot(p.x - B.x, p.z - B.z) < HIT_R && hurt(DAMAGE, 'びゅんびゅんさまにぶつかった')) {
      B.giveup = GIVEUP_SEC; const a = Math.atan2(B.z - p.z, B.x - p.x);
      [B.dx, B.dy] = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? [Math.sign(Math.cos(a)), 0] : [0, Math.sign(Math.sin(a))]; B.tx = undefined;
    }
    // ガラガラガラ……（キャスターの音）
    B.sndT -= dt; if (B.sndT <= 0) { const s = spatial(B.x, B.z, HEAR); burst({ vol: 0.16 * s.vol, pan: s.pan, freq: 1400 + Math.random() * 900, q: 1.5, dur: 0.03 }); B.sndT = 0.045; }
  }
  mesh.position.set(B.x, 0.58, B.z);
  // カートの進む向きに横向きで見せる（進む向きに対して直角の面）
  mesh.rotation.y = Math.atan2(B.dx, B.dy) + Math.PI / 2;
}
function hideByun() { mesh.visible = false; }
export { B as byun, placeByun, updateByun, hideByun };
