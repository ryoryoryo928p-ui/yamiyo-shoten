// 仮のドット絵を、文字の並びからテクスチャにする（答え20：あとで Maro の絵に差しかえ）
import * as THREE from '../vendor/three.module.js';

function artTex(rows, colors) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '.' || !colors[ch]) return; g.fillStyle = colors[ch]; g.fillRect(x, y, 1, 1); }));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return t;
}
// 画面に入っていて、さえぎる物がなければ「見ている」
const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), tmp = new THREE.Vector3();
function seenBy(camera, hasLOS, p, x, z, ys = [0.3, 0.8, 1.2]) {
  camera.updateMatrixWorld(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
  return ys.some(y => frustum.containsPoint(tmp.set(x, y, z))) && hasLOS(p.x, p.z, x, z);
}
export { artTex, seenBy };
