// メモの商品を取れる棚のマス：近づくと（BLINK_NEAR 以内）やわらかい黄色でゆっくり点滅する。取ったら消える
import * as THREE from '../vendor/three.module.js';
import { SB, sightHeight } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';

const BLINK_NEAR = 5;      // 点滅が見えはじめる距離（m）
const BLINK_SEC = 1.0;     // 1回の明るさの周期（秒）
const mat = new THREE.MeshBasicMaterial({ color: 0xffc84a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const unit = new THREE.BoxGeometry(1, 1, 1);
const meshes = [];   // メモの何番目の商品か、と同じ並び

// 新しいメモのたびに、商品ごとの印を、選んだマスの棚に重ねる
function placeTargets(list) {
  while (meshes.length < list.length) { const m = new THREE.Mesh(unit, mat); m.visible = false; scene.add(m); meshes.push(m); }
  meshes.forEach((m, i) => {
    const it = list[i]; if (!it) { m.visible = false; return; }
    const [x, y] = it.cell, b = SB[x + ',' + y] || { cx: x + .5, cz: y + .5, sx: 1, sz: 1 };
    const h = sightHeight(x, y) || 1.0;
    m.position.set(b.cx, h / 2, b.cz); m.scale.set(b.sx + 0.05, h + 0.03, b.sz + 0.05);
  });
}
function updateTargets() {
  mat.opacity = 0.15 + 0.4 * (0.5 + 0.5 * Math.sin(performance.now() / 1000 * Math.PI * 2 / BLINK_SEC));
  meshes.forEach((m, i) => {
    const it = G.list[i];
    m.visible = !!it && !it.got && G.state === 'play' && Math.hypot(p.x - m.position.x, p.z - m.position.z) < BLINK_NEAR;
  });
}

export { BLINK_NEAR, placeTargets, updateTargets };
