// 怪異のドット絵。1文字=1ドット。'.'は透明。色は PALETTE。
// あとで本物の絵に差し替えるときは、このファイルの絵を書き換えるだけでよい。
export const PALETTE = { b: '#1c1c26', g: '#2e2e3c', w: '#e4e4ee', r: '#d21a1a' };

const body = [
 '..bbbbbbbb..',
 '.bbbbbbbbbb.',
 'bbbbbbbbbbbb',
 'bbbbbbbbbbbb',
 'bb.bbbbbb.bb',
 'bb.bbbbbb.bb',
 'bb.bbbbbb.bb',
 'bb.bbbbbb.bb',
 'bb.bbbbbb.bb',
 'bw.bbbbbb.wb',
 '.w.bbbbbb.w.',
 '...bbbbbb...',
 '...bbbbbb...',
 '...bb..bb...',
 '...bb..bb...',
 '...bb..bb...',
 '...bb..bb...',
 '..bbb..bbb..'];

// のっぺり：見つめている間だけ止まる怪異
export const MONSTER = {
  name: 'のっぺり',
  // 遠いとき
  far: [
   '....bbbb....',
   '...bbbbbb...',
   '..bbwwwwbb..',
   '..bwwwwwwb..',
   '..bwrwwrwb..',
   '..bwwwwwwb..',
   '..bwwrrwwb..',
   '..bbwwwwbb..',
   '...bbbbbb...',
   '....bbbb....', ...body],
  // 近いとき（目と口が大きくなる）
  near: [
   '....bbbb....',
   '...bbbbbb...',
   '..bbwwwwbb..',
   '..bwwwwwwb..',
   '..brrwwrrb..',
   '..brrwwrrb..',
   '..bwrrrrwb..',
   '..bbrrrrbb..',
   '...bbbbbb...',
   '....bbbb....', ...body],
};
