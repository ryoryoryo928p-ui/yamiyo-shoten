// しゃんしゃんさん（バックヤード）：鈴を持った小さな怪異。倒せない。自分ではダメージを与えない
// - 気づくと鈴を鳴らす：プレイヤーが4m以内（忍び足なら2m、走ると6m）。懐中電灯の光を当てると、距離に関係なくすぐ鳴らす
// - 一度鳴らすと8秒鳴り続ける。そのあと20秒は鳴らさない（その間に通り抜けられる）
// - 鳴っている間は、鈴から20m以内のバックヤードの怪異（カサカサさん、どろどろさん）が、鈴の場所へ集まる（ぴとぴとさんと同じ仕組み）
// - ふだんは、ゆっくりうろうろする（秒速0.5m）。鳴っていない間も、ときどき小さく鳴る（居場所の手がかり）
import * as THREE from '../vendor/three.module.js';
import { BACK, W } from './map.js';
import { scene, camera } from './scene.js';
import { G, p } from './state.js';
import { artTex } from './art.js';
import { inFlashAt } from './flash.js';
import { spatial, tone } from './sound.js';
import { wander, randomFloor, setLure } from './grid.js';

const NOTICE = { still: 4, walk: 4, sneak: 2, run: 6 }, RING_SEC = 8, COOL = 20, LURE_R = 20, SPEED = 0.5;
// 仮のドット絵（8×12）：おかっぱの小さな子ども、赤い着物、金の鈴
const ART = ['..kkkk..', '.kkkkkk.', '.kssssk.', '.ksesek.', '..ssss..', '.rrrrrr.', 'rrRrrRrr', 'srrrrrrY', '.rrrrrrY', '.rrRRrr.', '.rrrrrr.', '..w..w..'];
const tex = artTex(ART, { k: '#141012', s: '#e2d2c2', e: '#1a0c0c', r: '#a31c22', R: '#6e1015', Y: '#e8c34a', w: '#e8e4dc' });
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.8), new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.18, transparent: true, alphaTest: 0.5 }));
mesh.visible = false; scene.add(mesh);
const S = { on: false, x: 0, z: 0, tx: undefined, tz: undefined, dx: 1, dy: 0, ring: 0, cool: 0, bellT: 0, idleT: 0 };

function placeShan(on) {
  S.on = on; mesh.visible = false; if (!on) return;
  const c = randomFloor(BACK, (x, y) => Math.hypot(x - 2, y - 17) > 10);
  if (!c) { S.on = false; return; }
  Object.assign(S, { x: c[0] + .5, z: c[1] + .5, tx: undefined, ring: 0, cool: 0, idleT: 3 });
}
// しゃん（高い鈴の音を2つ重ねる）
function bell(vol) {
  const s = spatial(S.x, S.z, 24), v = vol * (0.15 + 0.85 * s.vol);
  tone({ freq: 2900 + Math.random() * 200, type: 'sine', dur: 0.35, vol: v, pan: s.pan });
  tone({ freq: 4350 + Math.random() * 300, type: 'sine', dur: 0.25, vol: v * 0.6, pan: s.pan, at: 0.03 });
}
function updateShan(dt) {
  mesh.visible = S.on && G.state !== 'wait'; if (!mesh.visible) return;
  let shake = 0;
  if (G.state === 'play') {
    const d = Math.hypot(p.x - S.x, p.z - S.z);
    if (S.ring > 0) {
      S.ring -= dt; shake = 1;
      setLure(S.x, S.z, LURE_R, 0.5);                         // 鳴っている間、怪異を呼びつづける
      S.bellT -= dt; if (S.bellT <= 0) { bell(0.16); S.bellT = 0.22; }
      if (S.ring <= 0) S.cool = COOL;
    } else {
      S.cool = Math.max(0, S.cool - dt);
      wander(S, BACK, SPEED, dt, 0.3);
      const r = G.sneak || G.moveMode === 'sneak' ? NOTICE.sneak : NOTICE[G.moveMode] || 4;   // 忍び足（ボタンを押しているときも）は2m
      const noticed = d < r || inFlashAt(S.x, 0.45, S.z, 14);
      if (S.cool <= 0 && noticed) { S.ring = RING_SEC; S.bellT = 0; }
      S.idleT -= dt; if (S.idleT <= 0) { bell(0.035); S.idleT = 4 + Math.random() * 3; }   // ときどき小さく鳴る
    }
  }
  mesh.position.set(S.x + (shake ? Math.sin(performance.now() / 40) * 0.03 : 0), 0.4, S.z);
  mesh.lookAt(camera.position.x, 0.4, camera.position.z);
}
function hideShan() { mesh.visible = false; }
export { S as shan, placeShan, updateShan, hideShan };
