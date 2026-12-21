// 闇夜商店：入口。ファイルを読み込む順番が、店を組み立てる順番になる
import './noselect.js';
import { $, EYE, H, lightsOn, regionAt, BACK, EXITS, openCells, SB, blockedAt, leftUnlocked, lockedCells } from './map.js';
import { G, p, mon, speedMul } from './state.js';
import { renderer, scene, camera, ambient } from './scene.js';
import './store.js';
import './shelves.js';
import './registers.js';
import './signs.js';
import { swingDoors, slideDoors, exitDoors, updateDoors, updateExitDoors } from './doors.js';
import { pool, flash, updateFlicker } from './lights.js';
import { keys, stick, move, begin, showStart } from './player.js';
import { mMesh, spawnMonster, updateMonster, retry } from './monster.js';
import { MONSTER_KIND, onCatch, catCells, regCell, newList, nearAction, doAction, updateGoal } from './shop.js';
import { drawMini } from './minimap.js';
import { updateTargets } from './target.js';
import { updateKeys, keys as keyItems } from './keys.js';
import { updateItems, items, useSlot } from './items.js';
import { kasas, updateKasa, hideKasa } from './kasa.js';
import { yuka, updateYuka, hideYuka } from './yuka.js';
import { hita, updateHita, hideHita } from './hita.js';
import { byun, updateByun, hideByun } from './byun.js';
import { neji, updateNeji, hideNeji } from './neji.js';
import { guru, updateGuru, hideGuru } from './guru.js';
import { doro, updateDoro, hideDoro } from './doro.js';
import { nico, updateNico, hideNico } from './nico.js';
import { hiso, updateHiso, hideHiso } from './hiso.js';
import { okai, updateOkai, hideOkai } from './okai.js';
import { pitos, updatePito, hidePito } from './pito.js';
import { potsu, updatePotsu, hidePotsu } from './potsu.js';
import { shan, updateShan, hideShan } from './shan.js';
import { peta, petaPrints, updatePeta, hidePeta } from './peta.js';
import { lure } from './grid.js';
import { updateWhistle } from './carry.js';
import { lightMul, ambientMul, monMul } from './tonight.js';
import { sfx, setMuted, isMuted } from './sound.js';
import { updateBgm, setThreat } from './bgm.js';
import { updateLate } from './late.js';
import { updateEmerge } from './emerge.js';
import { updateEvents, lightEv, ambientEv, triggerEvent, evState } from './events.js';
import { updateRooms, roomState, collapse } from './rooms.js';
import { nosi, updateNosi, triggerNosi, NOSI_SPEED } from './nosi.js';
import { updateAmida, amida } from './amida.js';
import { letterbox } from './letterbox.js';
import { updateGrace, grace, snapshot, keepAway } from './doorguard.js';
import { hasLOS } from './monster.js';
import { keys as inputKeys } from './player.js';
import { renderHand, resizeHand, handRig } from './hand.js';
import { chika, updateChika } from './chika.js';
import { mogu, updateMogu } from './mogu.js';
import { nyoki, updateNyoki } from './nyoki.js';

const SNEAK_STICK = 0.4;                            // スマホ：スティックをこれより小さく倒すと忍び足（いっぱいに倒して1）
const AMBIENT_STORE = 0.35, AMBIENT_BACK = 0.12;   // 全体の明るさ：店内／バックヤード
const LIGHT_STORE = 6.5, LIGHT_BACK = 3.5;          // 天井の明かり：店内／バックヤードのちらつく明かり

// 最初の怪異の位置と、最初の買い物メモ（この順番で決める）
spawnMonster();
newList();

// ---------- 音：BGM と、怪異が近いときの心臓の音 ----------
function updateSound(dt) {
  const near = (x, z, r) => Math.max(0, 1 - Math.hypot(p.x - x, p.z - z) / r);
  let th = 0;
  if (G.monsterOn && G.state === 'play' && !(G.whistleT > 0)) {
    if (G.noppe && !(mon.giveup > 0)) th = near(mon.x, mon.z, 10);
    for (const k of kasas) if (k.state === 'warn' || k.state === 'fall') th = 1; else if (k.state === 'crawl') th = Math.max(th, near(k.x, k.z, 6) * 0.6);
    if (neji.on && (neji.state === 'flail' || neji.state === 'charge')) th = Math.max(th, 0.9);
    if (guru.on) th = Math.max(th, near(guru.x, guru.z, 8));
    if (shan.on && shan.ring > 0) th = Math.max(th, 0.7);
    if (peta.on) th = Math.max(th, near(peta.x, peta.z, 6) * 0.6);
    if (doro.on) th = Math.max(th, G.grab > 0 ? 1 : near(doro.x, doro.z, 6) * 0.7);
    if (byun.on) th = Math.max(th, near(byun.x, byun.z, 8) * 0.6);
    if (yuka.state === 'melt') th = 1; else if (yuka.state === 'follow' && yuka.away > 20) th = Math.max(th, 0.7);
    if (hiso.on) th = Math.max(th, hiso.state === 'run' ? 1 : near(hiso.x, hiso.z, 8) * 0.4);
    if (okai.on && okai.state === 'wait') th = Math.max(th, near(okai.x, okai.z, 8) * 0.7);
    if (nico.on && nico.sees) th = Math.max(th, 0.5);
    if (lure.t > 0 && Math.hypot(p.x - lure.x, p.z - lure.z) < 6) th = Math.max(th, 0.6);
  }
  setThreat(th);
  const inBack = regionAt(Math.floor(p.x), Math.floor(p.z)) === BACK || G.ikai;
  updateBgm(dt, G.state === 'play' || G.state === 'carried' ? (inBack ? 'back' : 'store') : G.state === 'wait' ? 'title' : 'over');
}
// 音を消す／出す（左下の 🔊、V キー）
function renderSnd() { $('snd').textContent = isMuted() ? '🔇' : '🔊'; }
$('snd').addEventListener('pointerdown', e => { e.stopPropagation(); setMuted(!isMuted()); renderSnd(); });
addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat) { setMuted(!isMuted()); renderSnd(); } });
renderSnd();
// 全画面（ブラウザの上の帯を消す）：PC と Android で使える。iPhone の Safari は対応していないので、ボタンを出さない（「ホーム画面に追加」で全画面になる）
{
  const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
  const standalone = matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (req && !standalone) {
    $('fs').style.display = 'flex';
    $('fs').addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { const r = req.call(el); if (r && r.catch) r.catch(() => {}); try { screen.orientation.lock('landscape').catch(() => {}); } catch (err) {} }
    });
  }
}

// 扉の出待ち禁止（のしのしさまのイベント中だけ）で見張る怪異（ゆか、ヒタヒタさん、のしのしさま本人は対象外）
function guardList() {
  const l = [];
  if (G.noppe) l.push({ o: mon, watched: mon.watched });
  for (const k of kasas) if (k.state && k.state !== 'gone') l.push({ o: k });
  for (const o of [byun, neji, guru, doro, nico, hiso, okai, potsu, shan, peta]) if (o.on) l.push({ o });
  return l;
}
// ---------- loop ----------
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); resizeHand(w, h); }
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let fx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + stick.x;
  let fz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) + stick.y;
  if (keys.ArrowLeft) p.yaw += 1.9 * dt; if (keys.ArrowRight) p.yaw -= 1.9 * dt;
  if (keys.ArrowUp) fz -= 1; if (keys.ArrowDown) fz += 1;
  const l = Math.hypot(fx, fz); if (l > 1) { fx /= l; fz /= l; }
  // 歩き方：忍び足（C キー／右クリック／スマホの「忍」）1.5、ふつう3.0、走る（Shift）5.2 m/秒。ニコニコさんに見られている間は2割遅い
  // スマホ：左のスティックを少しだけ倒すと忍び足（SNEAK_STICK より小さく倒している間。速さは倒し方によらず忍び足の速さ）
  const sl = Math.hypot(stick.x, stick.y), stickSneak = sl > 0.05 && sl < SNEAK_STICK;
  if (stickSneak && l > 0.05) { fx /= l; fz /= l; }
  const sneak = keys.KeyC || keys.MouseRight || G.sneak || stickSneak, run0 = !sneak && (keys.ShiftLeft || keys.ShiftRight);
  G.moveMode = l < 0.05 ? 'still' : sneak ? 'sneak' : run0 ? 'run' : 'walk';
  const sp = (sneak ? 1.5 : run0 ? 5.2 : 3.0) * (G.slow || 1) * speedMul() * (G.heavyT > 0 ? 0.7 : 1) * dt;   // 手形を踏むと足が重い（ぺたぺたさん）
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  move((fx * c + fz * s) * sp, (-fx * s + fz * c) * sp);
  const run = run0, bob0 = p.bob;
  if (l > 0.05) p.bob += dt * (run ? 11 : sneak ? 5 : 7.5) * speedMul();
  // 足音（一歩ごと）
  if (G.state === 'play' && Math.floor(p.bob / Math.PI) !== Math.floor(bob0 / Math.PI)) sfx('step', { run, sneak, back: regionAt(Math.floor(p.x), Math.floor(p.z)) === BACK });
  camera.position.set(p.x, EYE + Math.sin(p.bob) * 0.025 * Math.min(1, l), p.z);
  camera.rotation.set(p.pitch, p.yaw, 0);
  flash.visible = G.flashOn;
  // nearest ceiling lights
  const ds = lightsOn.map(q => ({ q, d: (q.x + .5 - p.x) ** 2 + (q.y + .5 - p.z) ** 2 })).sort((a, b) => a.d - b.d);
  updateFlicker(now / 1000);
  pool.forEach((pl, i) => { const q = ds[i]; if (q) { pl.position.set(q.q.x + .5, H - 0.3, q.q.y + .5); pl.intensity = q.q.mode === 'flicker' ? (G.breakerT > 0 ? LIGHT_STORE : LIGHT_BACK * q.q.level) : (q.q.off ? 0 : LIGHT_STORE * lightMul() * lightEv()); } });
  // バックヤードにいる間は、全体の明るさを下げる（懐中電灯が頼り）
  const inBack = regionAt(Math.floor(p.x), Math.floor(p.z)) === BACK || G.ikai;   // 異界のあみだ（js/amida.js）の中も暗い
  ambient.intensity += ((inBack ? (G.breakerT > 0 ? AMBIENT_STORE : AMBIENT_BACK) : AMBIENT_STORE * ambientMul() * ambientEv()) - ambient.intensity) * Math.min(1, dt * 3);
  updateDoors(dt); updateExitDoors(dt);
  updateGoal(); updateTargets(); updateKeys(); updateItems(dt); updateRooms(dt);
  if (G.state === 'play') { G.safeT = Math.max(0, G.safeT - dt); G.freezeT = Math.max(0, G.freezeT - dt); G.heavyT = Math.max(0, G.heavyT - dt); }
  // ホイッスルで止まっている間（G.whistleT > 0）は、怪異をまったく動かさない（当たりも、タイマーも止まる）
  updateWhistle(dt);
  updateLate(dt);        // 5分たつと、店内の怪異がもう1体ふえる
  updateEmerge(dt);      // 怪異が飲料・お酒の棚から浮かび上がる（js/emerge.js）
  updateEvents(dt);      // 夜の途中の出来事（冷凍ケース、缶、停電、床から浮き上がる）
  // 扉の出待ち禁止（js/doorguard.js）は、のしのしさまのイベント中だけ（G.doorGuard）。イベント外は従来どおり
  // イベント中：バタンから、ベーカリーの裏の扉を抜けて、扉を通った直後の猶予（3秒か4m）が終わるまで。チェイスが終わった瞬間には切れない
  const graceOn = G.state === 'play' && updateGrace(dt);
  const np = nosi.phase;
  G.doorGuard = G.state === 'play' && G.monsterOn && (np === 'emerge' || np === 'chase' || ((np === 'stare' || np === 'fade') && graceOn));
  // 扉を通った直後は、怪異は全員その場で止まる（ホイッスルと同じ止め方）。のしのしさま本人は止めない
  const frozen = G.whistleT > 0 || (G.doorGuard && graceOn);
  // のしのしさまに追われている間（G.nosiChase）は、ほかのバックヤードの怪異は出てこない（カサカサさん、どろどろさん、ぴとぴとさん、しゃんしゃんさん、ヒタヒタさん）
  const solo = G.nosiChase;
  if (solo) { hideKasa(); hideDoro(); hidePito(); hideShan(); hideHita(); }
  // 寄らない：更新の前の位置を覚えておき、扉に寄ったら戻す
  const guarded = G.monsterOn && G.state === 'play' && G.doorGuard ? guardList() : [], before = snapshot(guarded);
  if (G.monsterOn) { if (!frozen) { const md = dt * monMul(); if (!solo) { updateKasa(md); updateHita(dt); updateDoro(md); updatePito(dt); updateShan(md); } updateYuka(dt); updateByun(md); updateNeji(md); updateGuru(md); updateNico(dt); updateHiso(md); updateOkai(md); updatePotsu(md); updatePeta(md); } }
  else { hideKasa(); hideYuka(); hideHita(); hideByun(); hideNeji(); hideGuru(); hideDoro(); hideNico(); hideHiso(); hideOkai(); hidePito(); hidePotsu(); hideShan(); hidePeta(); lure.t = 0; }   // 怪異 OFF（見学モード）では、ほかの怪異も出ない
  if (G.state === 'play' && !frozen) lure.t = Math.max(0, lure.t - dt);
  if (!G.monsterOn || !G.noppe) { mon.watched = false; mMesh.visible = false; }   // のっぺりがいない回は、何もしない
  else if (G.state !== 'wait') { if (!frozen) updateMonster(dt * monMul()); } else mMesh.position.set(mon.x, 0.95, mon.z);
  if (guarded.length && !frozen) keepAway(guarded, before, dt, hasLOS);
  updateChika(dt); updateMogu(dt); updateNyoki(dt);   // 固定イベント：ちかちかさん（偽の誘導灯）、もぐもぐさん（イートイン）、にょきにょきさん（棚の腕）。抽選の枠には入らない
  updateNosi(dt, G.whistleT > 0);   // のしのしさま（js/nosi.js）。出てくる場面も、追ってくる間も、扉を通った直後の猶予では止めない（ホイッスルだけが止める）
  updateAmida(dt);   // 異界のあみだくじ（js/amida.js）：壁がせり上がる・沈む、赤黒く染まる
  updateSound(dt);
  renderer.render(scene, camera);
  renderHand(dt, Math.min(1, l), run, ambient.intensity);   // 右手と懐中電灯（js/hand.js）
  drawMini();
  $('pos').textContent = `x ${p.x.toFixed(1)}  z ${p.z.toFixed(1)}`;
  requestAnimationFrame(frame);
}
window.__dbg = { potsu, shan, peta, petaPrints, triggerEvent, evState, EXITS, openCells, get exitName() { return G.exitName; }, get startName() { return G.startName; }, begin, showStart, exitDoors, leftUnlocked, get safeLeft() { return G.safeT; }, onCatch, get hp() { return G.hp; }, MONSTER_KIND, get list() { return G.list; }, get paid() { return G.paid; }, doAction, nearAction, catCells, regCell, swingDoors, slideDoors, p, camera, scene, mon, SB, blockedAt, get state() { return G.state; }, retry, lockedCells, keyItems, get keys() { return [...G.keys]; }, regionAt, ambient, G, items, useSlot, kasas, yuka, hita, byun, neji, guru, doro, nico, hiso, okai, pitos, lure, roomState, collapse, nosi, triggerNosi, NOSI_SPEED, amida, letterbox, grace, input: inputKeys, hasLOS, handRig, chika, mogu, nyoki };
requestAnimationFrame(frame);
