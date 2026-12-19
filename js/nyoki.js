// にょきにょきさん（2026-12-19、まろの依頼）：棚の腕。固定イベント。怪異の抽選の枠には入らない。1回の挑戦で1回まで
// - NYOKI_P の確率で、メモの商品のうち1品だけが対象になる（薬＝薬局の棚の商品は対象外）
// - 対象の商品が光って見える距離（js/target.js の BLINK_NEAR＝5m）に入ると、棚の奥から制服の袖の長い腕がにょきっと出てきて、
//   その商品を押さえる。棚をかき分ける音（字幕つき）。取る前に、腕が出ていることが分かる（決定の表示にも「腕が押さえている」と出る）
// - 取り方は3つ：
//   1. 懐中電灯を消して、忍び足で近づいて取る → 安全。忍び足は今までの忍び足（PC は C か右クリック、スマホはスティックを少し倒す）。
//      判定：取った瞬間に懐中電灯が消えていて、腕から LOUD_R m 以内で、直前の LOUD_SEC 秒に「歩く・走る」をしていないこと（立ち止まりと忍び足はよい）
//   2. 指が緩む瞬間に取る → 安全。CYCLE 秒ごとに LOOSE 秒、指が商品から浮く（見た目で分かる）
//   3. そのまま取る → 掴まれて体力-1。商品は取れて、腕は引っこむ（もう出ない。続けて当たらない）
// - 懐中電灯を当てると、指がこわばって強く押さえる（字幕）。光を当てる怪異とは逆に、消す方が安全
// - その商品を取るまで腕はいる。ほかの商品には何もしない。取ったら、その回はもう出ない
// - 怪異 OFF／見学モードでは出ない。ホイッスルで止まっている間は掴まない
import * as THREE from '../vendor/three.module.js';
import { SB, tileAt, isSolid, regionAt, STORE, sightHeight } from './map.js';
import { scene } from './scene.js';
import { G, p } from './state.js';
import { BLINK_NEAR } from './target.js';
import { inFlashAt } from './flash.js';
import { hurt, renderMemo, toast } from './shop.js';
import { say } from './voice.js';
import { spatial, burst, tone, sfx } from './sound.js';

// ---------- 数値（案。ここだけ変えればよい） ----------
const NYOKI_P = 0.5;        // 起きる確率
const APPEAR_R = BLINK_NEAR; // 腕が出てくる距離（m）＝商品が光って見える距離
const CYCLE = 8, LOOSE = 2; // 指が緩む：CYCLE 秒ごとに LOOSE 秒
const LOUD_R = 4, LOUD_SEC = 1.5;   // 忍び足の判定：この距離の中で歩く・走ると、この秒数のあいだ気づかれている
const DAMAGE = 1;

// ---------- 見た目：白い制服の袖（赤い袖口）、青白い手と指。腕の付け根は棚の奥 ----------
const lam = c => new THREE.MeshLambertMaterial({ color: c });
const skin = lam(0xb9b4ac), cloth = lam(0xe8e8e0), cuffM = lam(0xa8323a);
const arm = new THREE.Group(); arm.visible = false; scene.add(arm);   // ローカルの +z が通路の向き。原点は棚の前の面、高さは商品の段
const slide = new THREE.Group(); arm.add(slide);                      // 出てくる・引っこむ（z を動かす）
// 袖は棚の奥から、商品の上のすきまを通って通路へ突き出る。手首で下へ折れて、手のひらで商品の上を押さえ、指は商品の前に垂れる
const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.8), cloth); sleeve.position.set(0, 0.42, -0.1); slide.add(sleeve);
const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.05), cuffM); cuff.position.set(0, 0.42, 0.29); slide.add(cuff);
const HAND_Y = 0.42;
const hand = new THREE.Group(); hand.position.set(0, HAND_Y, 0.31); slide.add(hand);   // 手首
const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.26), skin); wrist.position.set(0, -0.09, -0.11); wrist.rotation.x = -0.68; hand.add(wrist);
const palm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.16), skin); palm.position.set(0, -0.19, -0.25); hand.add(palm);
const fingers = [];
for (let i = 0; i < 4; i++) {
  const f = new THREE.Group(); f.position.set(-0.055 + i * 0.037, -0.19, -0.17); hand.add(f);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.025), skin); m.position.y = -0.065; f.add(m);
  fingers.push(f);
}
const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.1, 0.025), skin); thumb.position.set(0.09, -0.23, -0.24); thumb.rotation.z = 0.4; hand.add(thumb);
const product = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.12), lam(0xd8a040)); product.position.set(0, 0.1, 0.05); arm.add(product);

// ---------- 状態（G.room.nyoki に残す。途中セーブにも入る）：on、idx（メモの何番目）、st＝''（まだ）／'out'（出ている）／'done' ----------
const S = () => G.room && G.room.nyoki;
const N = { out: 0, cyc: 0, loud: 0, clench: 0, clenchSubT: 0, rustleT: 0, retract: -1, lunge: 0, dir: null };
const active = () => G.monsterOn && !G.tourMode;
const target = () => { const s = S(); return s && s.on && G.list[s.idx]; };
const isLoose = () => N.cyc % CYCLE >= CYCLE - LOOSE;

// 腕の向き：その棚のマスに面した通路のうち、いまプレイヤーに近い方
function place(it) {
  const [x, y] = it.cell, b = SB[x + ',' + y] || { cx: x + .5, cz: y + .5, sx: 1, sz: 1 };
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => tileAt(x + dx, y + dy) === '_' && !isSolid(x + dx, y + dy) && regionAt(x + dx, y + dy) === STORE);
  sides.sort((a, c) => Math.hypot(p.x - (x + .5 + a[0]), p.z - (y + .5 + a[1])) - Math.hypot(p.x - (x + .5 + c[0]), p.z - (y + .5 + c[1])));
  const [dx, dy] = sides[0] || [0, 1];
  const h = sightHeight(x, y) || 1.0, ys = Math.max(0.5, Math.min(1.2, h * 0.55));
  arm.position.set(b.cx + dx * b.sx / 2, ys, b.cz + dy * b.sz / 2); arm.rotation.y = Math.atan2(dx, dy);
  N.dir = [dx, dy];
}
function rustle(vol = 1) {
  const sp = spatial(arm.position.x, arm.position.z, 14);
  for (let i = 0; i < 7; i++) burst({ vol: (0.04 + 0.2 * sp.vol) * vol * (0.6 + Math.random() * 0.6), freq: 1800 + Math.random() * 2400, q: 0.8, dur: 0.05 + Math.random() * 0.05, at: i * 0.07 + Math.random() * 0.03, pan: sp.pan });
}
function emerge(it) {
  S().st = 'out'; N.out = 0; N.cyc = 0; N.retract = -1; place(it);
  rustle(1.2); setTimeout(() => rustle(0.8), 450);
  say('', 'ガサガサッ……（棚の奥を、何かがかき分ける音）', 'none');
  setTimeout(() => { if (S() && S().st === 'out') toast(`棚の奥から腕が出てきて、${it.name}を押さえている……`); }, 700);
}
function finish() { S().st = 'done'; N.retract = 0; }

// 決定の表示に足す一言（js/shop.js の nearAction から）
G.takeNote = it => { const s = S(); return s && s.st === 'out' && active() && target() === it ? '（棚の腕が押さえている）' : ''; };
// 取るとき（js/shop.js の doAction から）。true を返したら、ここで取り終えている
G.onTake = it => {
  const s = S(); if (!s || s.st !== 'out' || !active() || target() !== it) return false;
  const quiet = !G.flashOn && N.loud <= 0, safe = quiet || isLoose() || G.whistleT > 0;
  if (safe) {
    it.got = true; sfx('take'); renderMemo(); finish();
    toast(quiet ? `${it.name}を、そっと取った。腕は気づかずに引っこんだ` : isLoose() ? `指が緩んだすきに、${it.name}を取った` : `${it.name}を取った`);
    return true;
  }
  N.lunge = 0.35; tone({ freq: 110, type: 'sawtooth', dur: 0.25, vol: 0.08, slide: 0.6 }); rustle(1.4);
  const hit = hurt(DAMAGE, '棚の腕に、手首を掴まれた');
  if (G.state !== 'play') return true;   // 体力がなくなった
  it.got = true; renderMemo(); finish();
  setTimeout(() => toast(hit ? `振りほどいた……${it.name}は取れた。腕は引っこんだ` : `${it.name}を、振りほどいて取った`), 1500);
  return true;
};

function updateNyoki(dt) {
  if (!G.room) return;
  if (!G.room.nyoki) {   // 新しい回。テスト用：G.forceNyoki = true / false
    const c = G.list.map((it, i) => (it.k !== 'n' && !it.got ? i : -1)).filter(i => i >= 0);
    const r = G.forceNyoki !== undefined ? G.forceNyoki : Math.random() < NYOKI_P;
    G.room.nyoki = { on: r && c.length ? 1 : 0, idx: c.length ? c[Math.floor(Math.random() * c.length)] : -1, st: '' };
    Object.assign(N, { retract: -1, loud: 0, dir: null });
  }
  const s = S(), it = target();
  const show = it && active() && (G.state === 'play' || G.state === 'carried') && (s.st === 'out' || (s.st === 'done' && N.retract >= 0));
  if (!show) { arm.visible = false; if (s.st === 'done') N.retract = -1; }
  if (!it) return;
  if (s.st === '' && it.got) { s.st = 'done'; return; }   // 腕が出る前に取った（盗られて取り直す場合も、もう出ない）
  if (G.state !== 'play' || !active()) return;
  const d = Math.hypot(p.x - it.cell[0] - .5, p.z - it.cell[1] - .5);
  if (s.st === '' && d < APPEAR_R) emerge(it);
  if (!arm.visible && s.st === 'out') { arm.visible = true; if (!N.dir) place(it); }
  if (s.st === 'out') {
    N.out += dt; if (!(G.whistleT > 0)) N.cyc += dt;
    // 忍び足の判定：近くで歩く・走ると、しばらく気づかれている
    const da = Math.hypot(p.x - arm.position.x, p.z - arm.position.z);
    N.loud = Math.max(0, N.loud - dt); if (da < LOUD_R && (G.moveMode === 'walk' || G.moveMode === 'run')) N.loud = LOUD_SEC;
    // 懐中電灯を当てると、こわばって強く押さえる（字幕で知らせる）
    const lit = inFlashAt(arm.position.x, arm.position.y + 0.25, arm.position.z, 9);
    N.clench += ((lit ? 1 : 0) - N.clench) * Math.min(1, dt * 6);
    N.clenchSubT -= dt; if (lit && da < 7 && N.clenchSubT <= 0) { say('', 'ギュッ……（光を当てると、指がこわばって強く押さえた）', 'none'); burst({ vol: 0.08, freq: 700, q: 2, dur: 0.08 }); N.clenchSubT = 6; }
    N.rustleT -= dt; if (N.rustleT <= 0 && da < 9) { rustle(0.35); N.rustleT = 4 + Math.random() * 4; }
    // 出てくる（0.8秒）、指：緩んでいる間は商品から浮く。こわばると震える
    const k = Math.min(1, N.out / 0.8), e = k * k * (3 - 2 * k);
    slide.position.z = -0.9 * (1 - e) + (N.lunge > 0 ? Math.sin(N.lunge / 0.35 * Math.PI) * 0.25 : 0);
    const lo = isLoose() ? 1 : 0;
    hand.position.y = HAND_Y + lo * 0.08;
    const shake = N.clench * Math.sin(performance.now() / 25) * 0.08;
    fingers.forEach((f, i) => { f.rotation.x = -lo * 1.1 + shake + (1 - lo) * 0.15; f.rotation.z = lo * (i - 1.5) * 0.12; });
    product.visible = true;
  }
  if (N.lunge > 0) N.lunge = Math.max(0, N.lunge - dt);
  // 取ったあと：0.6秒で棚の奥へ引っこむ
  if (s.st === 'done' && N.retract >= 0) {
    N.retract += dt; product.visible = false;
    slide.position.z = -0.9 * Math.min(1, N.retract / 0.6) + (N.lunge > 0 ? Math.sin(N.lunge / 0.35 * Math.PI) * 0.25 : 0);
    if (N.retract > 0.65 && N.lunge <= 0) { N.retract = -1; arm.visible = false; }
  }
}
const nyoki = { get state() { return S(); }, N, arm, isLoose };
export { nyoki, updateNyoki, NYOKI_P, CYCLE, LOOSE };
