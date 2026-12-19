// レターボックス（映画のような上下の黒い枠）：イベント演出の共通の仕組み（2026-12-19 まろの依頼）
// - 使い方：letterbox.show(入る秒数) で上下から枠が入る、letterbox.hide(引く秒数) で引く、letterbox.clear() ですぐ消す
// - いまは、のしのしさまの出現演出だけが使う（js/nosi.js）。ほかのイベントへ広げるときは、そのイベントから show／hide を呼ぶだけ
// - 枠の高さは画面の高さの8%（HEIGHT_VH）。ただし低い画面（スマホ横持ち）でも字幕が入るように、最低 MIN_PX
// - 枠が出ている間：買い物メモとミニマップを薄く消す（FADE）。下の枠と字幕に重なる音・全画面のボタンとPCの操作説明も、同じように消す（操作が戻る前に戻る）。字幕（#sub、#nosiSub）は下の枠の中へ移して、はみ出さない大きさに縮める
//   枠が引くのに合わせて、メモ・ミニマップ・字幕も元に戻る。体力・電池・持ち物はさわらない（いつも見える）
// - 枠は触れない（pointer-events:none）。スマホのボタンやスティックの操作を邪魔しない。引き終わったら display:none にする
// - 時間は画面の時間（requestAnimationFrame）で動かす。呼ぶ側がゲームの時間で show／hide を呼ぶ
const HEIGHT_VH = 8, MIN_PX = 30;
const FADE = 0;                                   // 枠が出きったときの、メモとミニマップの濃さ（0＝完全に消す）
const FADE_IDS = ['mini', 'memo', 'snd', 'fs', 'hint'], CAP_IDS = ['sub', 'nosiSub'];

const bars = ['top', 'bottom'].map(side => {
  const b = document.createElement('div'); b.className = 'lb lb-' + side;
  b.style.cssText = `position:fixed;left:0;right:0;${side}:0;height:max(${HEIGHT_VH}vh,${MIN_PX}px);background:#000;pointer-events:none;z-index:3;display:none;will-change:transform`;
  document.body.appendChild(b); return b;
});
const L = { k: 0, from: 0, to: 0, t0: 0, dur: 0, raf: 0, saved: null };
const ease = x => x * x * (3 - 2 * x);
const barPx = () => Math.max(innerHeight * HEIGHT_VH / 100, MIN_PX);

// 動かす前の、元の値を覚える（元に戻すときは、これをそのまま書き戻す）
function save() {
  if (L.saved) return;
  L.saved = {};
  for (const id of [...FADE_IDS, ...CAP_IDS]) {
    const el = document.getElementById(id); if (!el) continue;
    const s = el.style;
    L.saved[id] = { opacity: s.opacity, pointerEvents: s.pointerEvents, bottom: s.bottom, transform: s.transform, whiteSpace: s.whiteSpace, maxWidth: s.maxWidth, transformOrigin: s.transformOrigin };
    if (CAP_IDS.includes(id)) L.saved[id].base = parseFloat(getComputedStyle(el).bottom) || 0;   // ふだんの字幕の位置（px）
  }
}
function restore() {
  if (!L.saved) return;
  for (const id in L.saved) {
    const el = document.getElementById(id); if (!el) continue;
    const o = L.saved[id];
    if (FADE_IDS.includes(id)) { el.style.pointerEvents = o.pointerEvents; el.style.opacity = o.opacity; }
    else { el.style.bottom = o.bottom; el.style.transform = o.transform; el.style.whiteSpace = o.whiteSpace; el.style.maxWidth = o.maxWidth; el.style.transformOrigin = o.transformOrigin; }
  }
  L.saved = null;
}
function apply() {
  const k = L.k, h = barPx();
  bars[0].style.transform = `translateY(${-(1 - k) * 100}%)`;
  bars[1].style.transform = `translateY(${(1 - k) * 100}%)`;
  for (const b of bars) b.style.display = k > 0 ? 'block' : 'none';
  if (k <= 0) { restore(); return; }
  save();
  for (const id of FADE_IDS) {
    const el = document.getElementById(id); if (!el) continue;
    el.style.opacity = String(1 - (1 - FADE) * k); el.style.pointerEvents = 'none';   // 消えている間に、見えないメモをタップしない
  }
  // 字幕：ふだんの位置から、下の枠の真ん中へ。枠に収まる大きさに縮める（高さは枠の8割、幅は画面の94%まで）
  // 2つの字幕が同時に出ているとき（めったにない）は、イベントの字幕（#nosiSub）を枠の中に、声の字幕（#sub）を枠のすぐ上に置く
  const shown = id => { const e = document.getElementById(id); return e && parseFloat(getComputedStyle(e).opacity) > 0.05; };
  const both = shown('sub') && shown('nosiSub');
  for (const id of CAP_IDS) {
    const el = document.getElementById(id); if (!el) continue;
    const o = L.saved[id];
    el.style.whiteSpace = 'nowrap'; el.style.maxWidth = 'none'; el.style.transformOrigin = '50% 50%';
    const ew = el.offsetWidth || 1, eh = el.offsetHeight || 1;
    const fit = Math.min(1, h * 0.8 / eh, innerWidth * 0.94 / ew), s = 1 + (fit - 1) * k;
    const mid = both && id === 'sub' ? h + 4 + eh * fit / 2 : h / 2;
    const y = o.base + (mid - o.base) * k;                                    // 字幕の真ん中を置く高さ（下から）
    el.style.bottom = y + 'px';
    el.style.transform = `translate(-50%, ${50 * k}%) scale(${s})`;           // k=1 で、字幕の真ん中が枠の真ん中に来る
  }
}
function tick(now) {
  const x = L.dur > 0 ? Math.min(1, (now - L.t0) / (L.dur * 1000)) : 1;
  L.k = L.from + (L.to - L.from) * ease(x);
  apply();
  L.raf = x < 1 || L.k > 0 ? requestAnimationFrame(tick) : 0;   // 出ている間は毎コマ（字幕の出入りに合わせて置き場所を変える）
}
function go(to, sec) {
  cancelAnimationFrame(L.raf);
  L.from = L.k; L.to = to; L.t0 = performance.now(); L.dur = Math.max(0, sec);
  if (L.dur === 0) { L.k = to; apply(); L.raf = 0; } else L.raf = requestAnimationFrame(tick);
}
const letterbox = {
  show(sec = 0.3) { go(1, sec); },
  hide(sec = 0.5) { if (L.to !== 0 || L.k > 0) go(0, sec); },
  clear() { cancelAnimationFrame(L.raf); L.raf = 0; L.to = 0; L.k = 0; apply(); },
  get k() { return L.k; },                                  // 0＝出ていない、1＝出きっている
  get on() { return L.to > 0 || L.k > 0; },
  get heightPx() { return barPx(); },
};
addEventListener('resize', () => { if (L.k > 0) apply(); });
export { letterbox };
