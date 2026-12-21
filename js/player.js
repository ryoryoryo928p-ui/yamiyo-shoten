// 操作：キーボード、マウス、タッチ、歩く、開始画面と、選んだ扉から入る
import { clearRun, refreshContinue } from './runsave.js';
import { renderRecords } from './save.js';
import { $, leftUnlocked, EXITS, openCells, entranceSpot, blockedAt, relockAll, unlock, pharmUnlocked } from './map.js';
import { resetRooms } from './rooms.js';
import { placeKeys } from './keys.js';
import { resetItems, toggleFlash } from './items.js';
import { placeKasa } from './kasa.js';
import { resetYuka } from './yuka.js';
import { resetHita } from './hita.js';
import { placeByun } from './byun.js';
import { placeNeji } from './neji.js';
import { placeGuru } from './guru.js';
import { placeDoro } from './doro.js';
import { placeNico } from './nico.js';
import { placeHiso } from './hiso.js';
import { placeOkai } from './okai.js';
import { placePito } from './pito.js';
import { placePotsu } from './potsu.js';
import { placeShan } from './shan.js';
import { placePeta } from './peta.js';
import { applyCarry, renderCarry } from './carry.js';
import { setTonight, rollTonight, tonightNow } from './tonight.js';
// 1回の挑戦で出る怪異（案）：店内は のっぺり／びゅんびゅんさま／ネジネジくん／ぐるぐるさん／ひそひそさん／おかいけいさん／ニコニコさん から1種類（のっぺりは出やすく、重み3。ほかは重み1）。
// バックヤードは カサカサさん＋どろどろさん。ゆかは条件つき、ヒタヒタさんは演出なので数えない
const EXTRA = ['byun', 'neji', 'guru', 'hiso', 'okai', 'nico', 'peta'];   // 店内：のっぺりは毎回いて、このうち1種類がいっしょに出る。そのあと2分ごとに、いない種類が1体ずつ増える（js/late.js）
const EXTRA_BACK = ['doro', 'pito', 'shan'];   // ぴとぴとさんとしゃんしゃんさんは、どちらも怪異を集める役なので、同じ回には出ない                              // バックヤード：カサカサさん＋このうち1種類
import { canvas } from './scene.js';
import { setExitSigns, setSeal } from './doors.js';
import { G, p, START_FREEZE } from './state.js';
import { mMesh, spawnMonster } from './monster.js';
import { newList, toast } from './shop.js';

// ---------- player ----------
const keys = {};
function setMonster(v) { G.monsterOn = v; mMesh.visible = v && G.noppe; $('mon').textContent = v ? '👻 ON' : '👻 OFF'; }
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyF' && !e.repeat) toggleFlash(); if (e.code === 'KeyM') setMonster(!G.monsterOn); });
addEventListener('keyup', e => { keys[e.code] = false; });
const stick = { x: 0, y: 0 };
function move(dx, dz) {
  if (G.grab > 0 || G.state === 'carried' || G.hideT > 0 || G.cutT > 0 || G.knockT > 0) return;   // knockT：異界のあみだで段ボールを倒している間（js/amida.js）
    // cutT：のしのしさまが出てくる間（js/nosi.js）は動けない   // 足を掴まれている／運ばれている／個室に隠れている間は動けない
  if (!blockedAt(p.x + dx, p.z)) p.x += dx;
  if (!blockedAt(p.x, p.z + dz)) p.z += dz;
}

// ---------- input ----------
const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (touch) document.body.classList.add('touch');
function look(dx, dy, s) { p.yaw -= dx * s; p.pitch = Math.max(-1.2, Math.min(1.2, p.pitch - dy * s)); }
let locked = false;
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
addEventListener('mousemove', e => { if (locked) look(e.movementX, e.movementY, 0.0024); else if (e.buttons === 1 && !touch) look(e.movementX, e.movementY, 0.0035); });
// 開始画面で選んだ出入口から入る。出口は毎回ランダム（右・搬入口、解放済みなら左も）。入った扉が出口になることもある
// opt：続きから遊ぶとき、出口と追加の怪異と持ち込みと今夜の条件を前と同じにする（{ exit, extra, extraBack, carry, tonight, potsu }）
function begin(name, opt = {}) {
  if (name === 'left' && !leftUnlocked()) return;
  if (!opt.exit) clearRun();                     // 新しく始めたら、途中のセーブは消す
  G.startName = name;
  setTonight(opt.tonight !== undefined ? opt.tonight : G.tonight);   // 今夜の条件（開始画面で出ていたもの。続きから遊ぶときは保存したもの）
  applyCarry(opt.carry);                          // 持ち込みアイテム（開始画面で選んだもの。続きから遊ぶときは保存したもの）
  const cand = ['right', 'dock', ...(leftUnlocked() ? ['left'] : [])].filter(n => EXITS[n]);
  G.exitName = opt.exit && EXITS[opt.exit] ? opt.exit : cand[Math.floor(Math.random() * cand.length)];
  openCells.clear(); setExitSigns(G.exitName);
  setSeal(!(leftUnlocked() && (G.startName === 'left' || G.exitName === 'left')));
  Object.assign(p, entranceSpot(name), { pitch: 0 });
  relockAll(); G.keys.clear();                 // 鍵と扉は毎回はじめから（西出入口の鍵の記録だけは残る）
  if (pharmUnlocked()) unlock('pharmacy');    // 薬局の鍵を拾ったことがあれば、薬局のテープは最初から外れている
  resetRooms();                                 // 場所のギミック（js/rooms.js）
  setMonster(!G.tourMode); spawnMonster(); newList(); placeKeys(); resetItems(); placeKasa(); resetYuka(); resetHita();
  G.extra = opt.extra || G.forceExtra || EXTRA[Math.floor(Math.random() * EXTRA.length)];
  if (!EXTRA.includes(G.extra)) G.extra = EXTRA[Math.floor(Math.random() * EXTRA.length)];   // 前の版の記録（noppe）も、のっぺり以外のもう1体に
  G.extraBack = opt.extraBack || G.forceBack || EXTRA_BACK[Math.floor(Math.random() * EXTRA_BACK.length)];
  G.noppe = true; mMesh.visible = G.monsterOn;   // のっぺりは毎回出る
  placeByun(G.extra === 'byun'); placeNeji(G.extra === 'neji'); placeGuru(G.extra === 'guru');
  placeHiso(G.extra === 'hiso'); placeOkai(G.extra === 'okai'); placeNico(G.extra === 'nico');
  placeDoro(G.extraBack === 'doro'); placePito(G.extraBack === 'pito'); placeShan(G.extraBack === 'shan'); placePeta(G.extra === 'peta');
  // ぽつぽつさん：店内の怪異とは別枠で、30%の確率でいっしょに出る（停電の夜には出ない）
  G.potsu = opt.potsu !== undefined ? opt.potsu : G.forcePotsu !== undefined ? G.forcePotsu : G.tonight !== 'blackout' && Math.random() < 0.3;
  placePotsu(G.potsu);
  G.state = 'play'; G.startTime = performance.now(); G.freezeT = START_FREEZE;
  if (G.tonight) toast('🌙 今夜は、' + tonightNow().name);
  $('start').style.display = 'none'; $('over').style.display = 'none'; $('win').style.display = 'none';
  $('memo').style.display = 'block'; document.body.classList.remove('title');
  if (!touch) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
}
function showStart() {
  rollTonight();
  G.state = 'wait'; $('over').style.display = 'none'; $('win').style.display = 'none'; $('memo').style.display = 'none';
  $('start').style.display = 'flex'; document.body.classList.add('title'); refreshLeft(); renderCarry(); renderRecords(); refreshContinue();
  if (document.pointerLockElement) document.exitPointerLock();
}
$('goR').addEventListener('click', e => { e.stopPropagation(); begin('right'); });
$('goL').addEventListener('click', e => { e.stopPropagation(); begin('left'); });
// PC：左クリックで懐中電灯の入／切（F キーも使える）
// カーソルを固定できるとき：最初のクリックで固定し、そのあとのクリックで切りかえる
// 固定できないとき（ゲームのページの枠の中など）：ドラッグで見回し、動かさずにクリックすると切りかえる
let noLock = false, downX = 0, downY = 0, downT = 0, wantFlash = false;
document.addEventListener('pointerlockerror', () => { noLock = true; if (wantFlash) toggleFlash(); wantFlash = false; });
document.addEventListener('pointerlockchange', () => { wantFlash = false; });
canvas.addEventListener('mousedown', e => { downX = e.clientX; downY = e.clientY; downT = performance.now(); });
canvas.addEventListener('click', e => {
  if (touch || $('start').style.display !== 'none' || locked || G.state !== 'play') return;
  const tap = Math.hypot(e.clientX - downX, e.clientY - downY) < 6 && performance.now() - downT < 400;   // ドラッグ（見回し）ではない
  if (noLock) { if (tap) toggleFlash(); return; }
  wantFlash = tap;   // 固定できなかったら、このクリックで切りかえる
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { noLock = true; if (wantFlash) toggleFlash(); wantFlash = false; }); } catch (err) { noLock = true; if (tap) toggleFlash(); }
});
addEventListener('mousedown', e => { if (!touch && locked && e.button === 0 && G.state === 'play') toggleFlash(); });
// PC：右クリックを押している間は忍び足（C キーと同じ）。右クリックのメニューは出さない
addEventListener('mousedown', e => { if (!touch && e.button === 2 && G.state === 'play') keys.MouseRight = true; });
addEventListener('mouseup', e => { if (e.button === 2) keys.MouseRight = false; });
addEventListener('blur', () => { keys.MouseRight = false; });
addEventListener('contextmenu', e => { if (!touch && $('start').style.display === 'none') e.preventDefault(); });
$('fl').addEventListener('pointerdown', e => { e.stopPropagation(); toggleFlash(); });
// 忍び足（スマホ）：押すたびに入／切
$('sn').addEventListener('pointerdown', e => { e.stopPropagation(); G.sneak = !G.sneak; $('sn').classList.toggle('on', G.sneak); });
$('mon').addEventListener('pointerdown', e => { e.stopPropagation(); setMonster(!G.monsterOn); });
$('tour').addEventListener('click', e => { e.stopPropagation(); G.tourMode = !G.tourMode; setMonster(!G.tourMode); $('tour').classList.toggle('on', G.tourMode); $('tour').textContent = '見学モード（怪異なし）：' + (G.tourMode ? 'ON' : 'OFF'); });
// 遊び方（開始画面の「📖 遊び方」）
{
  const ops = touch ? ['左をなぞって移動', '右をなぞって見回し', '右上の🔦で懐中電灯', '左のスティックを少しだけ倒すと忍び足', '持ち物の枠をタップで使う', '「取る」ボタンで、拾う・カゴに入れる・会計'] : ['WASD / 矢印キーで移動', 'マウスで見回し', 'Shiftで走る', '右クリック（またはC）を押している間は忍び足', '左クリック（またはF）で懐中電灯', 'Eで、拾う・カゴに入れる・会計', '1〜4で持ち物を使う', 'Qでホイッスル', 'Vで音、Mで怪異のON/OFF'];
  $('guideBody').innerHTML = `
<h3>やること</h3><p>買い物メモの商品を、棚からカゴに入れる。<b>動くセルフレジ</b>で会計して、<b>緑の誘導灯が点いた出口</b>から出れば、脱出。</p>
<h3>操作</h3><ul>${ops.map(t => '<li>' + t + '</li>').join('')}</ul>
<h3>体力と持ち物</h3><ul><li>体力はハート3つ。怪異に当たると1つ減る。なくなったら終わり。</li><li><b>救急箱</b>は、使うとハートが1つ戻る。店内に1つと、バックヤードの<b>事務所</b>に1つある。<b>電池</b>は、店内にもバックヤードにも落ちていて、懐中電灯が切れたら自動で入れかわる。</li><li>持てるのは3つまで（持ち込みの🎒があれば4つ）。いっぱいだと拾えない。</li></ul>
<h3>忍び足（${touch ? 'スティックを少しだけ倒す' : '右クリックかCキーを押している間'}）</h3><ul><li>ゆっくり歩く（歩く速さの半分）かわりに、足音がほとんど鳴らない。</li><li>音につられて来る怪異（バックヤードの、天井から水が落ちてくるもの）に、気づかれにくくなる。</li><li>怪異に追われているときは、走って逃げたほうがいい。</li></ul>
<h3>怪異のこと</h3><ul><li>怪異は毎回ちがう。知らない相手は、まず離れて様子を見る。</li><li>見つめている間だけ止まる怪異がいる。振り返る・目を離す・光を当てる、が効く相手もいる。</li><li>バックヤードには、見つめても止まらないものがいる。</li><li>誘導灯が瞬いていたら、よく見て。</li><li>イートインで話しかけられたら、交換条件をよく聞いて。</li><li>棚から手が出ていたら、明かりと指をよく見て。</li><li>追いかけてくる怪異は、1分ほどで離れていく。</li><li>夜の途中で、びっくりすることが起きる（冷凍ケースが開く、缶が浮く、停電など）。ダメージはない。</li><li>5分たつと、店内の怪異がもう1体ふえる。</li></ul>
<h3>鍵と扉</h3><ul><li>鍵を見つけると、行ける場所がふえる。バックヤードにも、鍵が必要。</li><li><b>西出入口（左）</b>の鍵を拾うと、体力の最大が1つふえて、次から左の出入口から入れる。同時に、<b>持ち込みアイテム</b>が使えるようになる。</li></ul>
<h3>開始画面のこと</h3><ul><li>「今夜の条件」：夜ごとに、停電・霧・電池が少ない、などが変わる。「条件なし」にもできる。</li><li>「持ち込み」：西出入口の鍵を拾ったあとに、1つ選べる（懐中電灯・マイバッグ・安全第一・シューズ・ホイッスル）。</li><li>途中でやめても、「続きから」で、そのまま遊べる。</li></ul>`;
}
$('guideBtn').addEventListener('pointerup', e => { e.stopPropagation(); $('guide').style.display = 'block'; $('guide').scrollTop = 0; });
$('guideClose').addEventListener('pointerup', e => { e.stopPropagation(); $('guide').style.display = 'none'; });
$('how').innerHTML = (touch ? ['左をなぞって移動', '右をなぞって見回し', '右上の🔦で懐中電灯', 'スティックを少しだけ倒すと忍び足', '持ち物の枠をタップで使う'] : ['WASD / 矢印キーで移動', 'マウスで見回し（ドラッグでも可）', 'Shiftで走る', '右クリック（またはC）を押している間は忍び足', '左クリック（またはF）で懐中電灯', '1〜3で持ち物', 'Vで音', 'Escでカーソル解除']).map(t => '<span>' + t + '</span>').join('、');
$('goR').textContent = '東出入口（右）から入る';
// 左の出入口のボタン：西出入口の鍵を拾ったことがあれば選べる（開始画面を出すたびに見なおす）
function refreshLeft() { const u = leftUnlocked(); $('goL').classList.toggle('lock', !u); $('goL').innerHTML = u ? '西出入口（左）から入る' : '🔒 西出入口（左）<small>西出入口の鍵を手に入れると選べる</small>'; }
refreshLeft(); renderRecords();
// touch zones
const sk = $('stick'), kb = $('knob');
let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
$('zl').addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; sy = e.clientY; e.target.setPointerCapture(sid); sk.style.display = 'block'; sk.style.left = sx + 'px'; sk.style.top = sy + 'px'; });
$('zl').addEventListener('pointermove', e => {
  if (e.pointerId !== sid) return; let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 45;
  if (l > m) { dx *= m / l; dy *= m / l; } stick.x = dx / m; stick.y = dy / m; kb.style.left = (30 + dx) + 'px'; kb.style.top = (30 + dy) + 'px';
});
const endS = e => { if (e.pointerId !== sid) return; sid = null; stick.x = stick.y = 0; sk.style.display = 'none'; kb.style.left = kb.style.top = '30px'; };
$('zl').addEventListener('pointerup', endS); $('zl').addEventListener('pointercancel', endS);
$('zr').addEventListener('pointerdown', e => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; e.target.setPointerCapture(lid); });
$('zr').addEventListener('pointermove', e => { if (e.pointerId !== lid) return; look(e.clientX - lx, e.clientY - ly, 0.0055); lx = e.clientX; ly = e.clientY; });
const endL = e => { if (e.pointerId === lid) lid = null; };
$('zr').addEventListener('pointerup', endL); $('zr').addEventListener('pointercancel', endL);

export { keys, stick, touch, move, begin, showStart, setMonster };
