// 玩法。換成你的遊戲時整個檔重寫，留著 createGame 回傳的這幾個名字，main.js 就不用改。
export const FIELD = 5, SPEED = 4;   // 場地半邊長、每秒走幾公尺

/** 走一步。move = input.move：x 往右、y 往前，都照方塊自己的方向 */
export function stepBlock(b, move, dt) {
  const s = Math.sin(b.angle), c = Math.cos(b.angle), edge = v => Math.max(-FIELD, Math.min(FIELD, v));
  const x = edge(b.x + (move.x * c + move.y * s) * SPEED * dt), y = edge(b.y + (move.y * c - move.x * s) * SPEED * dt);
  return { x, y, angle: b.angle, far: b.far + Math.hypot(x - b.x, y - b.y) };
}
/** 存檔不一定是好的：少了或壞了就從頭 */
export function readBlock(v) {
  const ok = !!v && ['x', 'y', 'angle', 'far'].every(k => Number.isFinite(v[k]));
  return ok ? { x: v.x, y: v.y, angle: v.angle, far: v.far } : { x: 0, y: 0, angle: 0, far: 0 };
}

export function createGame({ canvas, sound }) {
  const pen = canvas.getContext('2d'), label = document.getElementById('far');
  let width = 1, height = 1, ratio = 1, block = readBlock(null), before = block, atEdge = false;
  return {
    /** 這款自己要下載的東西，report(0～1) 說到哪了。到 1 才會收掉進場遮罩 */
    async load(report) { report(1); },
    /** 開始一局。saved：上次 state() 給的，新的一局是 null */
    start(saved) { block = before = readBlock(saved); atEdge = false; },
    /** 要存起來的東西，JSON 放得下就好 */
    state: () => block,
    look(dx) { block = { ...block, angle: block.angle + dx }; before = { ...before, angle: block.angle }; },
    step(dt, move) {
      before = block; block = stepBlock(block, move, dt);
      const edge = Math.max(Math.abs(block.x), Math.abs(block.y)) >= FIELD;
      if (edge && !atEdge) sound.tone({ from: 200, to: 90, seconds: .15, volume: .25 });
      atEdge = edge;
    },
    resize(w, h, r) { width = w; height = h; ratio = r; canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); },
    /** part 0～1：離下一步還有多遠，畫在兩步中間才不會抖 */
    draw(part) {
      const scale = Math.min(width, height) / (FIELD * 2 + 2), at = k => before[k] + (block[k] - before[k]) * part;
      pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.fillStyle = '#20262d'; pen.fillRect(0, 0, width, height);
      pen.translate(width / 2, height / 2); pen.scale(scale, -scale);
      pen.fillStyle = '#39434d'; pen.fillRect(-FIELD - .5, -FIELD - .5, FIELD * 2 + 1, FIELD * 2 + 1);
      pen.translate(at('x'), at('y')); pen.rotate(-at('angle'));
      pen.fillStyle = '#f0a03c'; pen.fillRect(-.5, -.5, 1, 1); pen.fillStyle = '#20262d'; pen.fillRect(-.15, .2, .3, .2);   // 深色那一邊是前面
      const text = `走了 ${Math.floor(block.far)} 公尺`; if (label.textContent !== text) label.textContent = text;
    },
  };
}
