/* partmoor 0.36.0 titlesign | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
// A title drawn as a brush sign: characters with a thick coloured side down and to the right, a dark outline and two slashes. An SVG, sharp at any size.
// createTitleSign({ text, glyphs, font, fill = '#efe6cc', edge = '#9c2a20', line = '#1b100e', slash = edge, width, label = text, parent }) -> the <svg> element
//   text    2 to 6 characters look best: up to 3 stay on one line, more take two; "\n" sets the break yourself
//   glyphs  { 字: { d } }: outlines in a box of 1000 x 1000, y down (made when the game is built, so that no font has to be loaded). A character without one is drawn as text in `font`
//   width   CSS width; left out, the sign fills the box it is put in (top left)
// titleLines(text) -> the lines, each an array of characters
function titleLines(text) {
  const set = String(text).split('\n').map(l => [...l.trim()]).filter(l => l.length);
  if (set.length !== 1 || set[0].length <= 3) return set;
  const all = set[0], half = Math.ceil(all.length / 2);
  return [all.slice(0, half), all.slice(half)];
}
function createTitleSign({ text, glyphs = {}, font = 'serif', fill = '#efe6cc', edge = '#9c2a20', line = '#1b100e', slash = edge, width, label = text, parent } = {}) {
  const NS = 'http://www.w3.org/2000/svg', CELL = 1000, DEPTH = 100, OUT = 30;
  const make = (name, attrs, into) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); into?.appendChild(e); return e; };
  const lines = titleLines(text), indent = lines.length > 1 ? 420 : 0;
  const places = lines.flatMap((chars, row) => chars.map((c, i) => ({ c, x: row * indent + i * CELL, y: row * CELL * 0.98 })));
  const last = lines.length - 1, end = last * indent + (lines[last]?.length || 0) * CELL, foot = last * CELL * 0.98 + CELL;
  const right = Math.max(end + 520, ...places.map(p => p.x + CELL)), bottom = foot, pad = DEPTH + OUT * 4, lean = Math.ceil(right * 0.027);   // half of what the skew lifts and drops
  const svg = make('svg', { viewBox: `${900-pad / 2} ${-pad / 2 - lean} ${right + pad * 1.5} ${bottom + pad * 1.5 + lean * 2}`, preserveAspectRatio: 'xMinYMin slice', role: 'img', 'aria-label': String(label).replace(/\n/g, '') });
  svg.style.cssText = `display:block;overflow:visible;${width ? `width:${width}` : 'width:100%;height:100%'}`;
  const all = make('g', { transform: `translate(0 ${bottom / 2}) skewY(-3) translate(0 ${-bottom / 2})` }, svg);
  const shape = (into, at, dx, dy, attrs) => {
    const d = glyphs[at.c]?.d;
    if (d) return make('path', { d, transform: `translate(${at.x + dx} ${at.y + dy})`, ...attrs }, into);
    const t = make('text', { x: at.x + dx + CELL / 2, y: at.y + dy + CELL * 0.86, 'text-anchor': 'middle', 'font-size': CELL * 0.96, 'font-family': font, 'font-weight': 900, ...attrs }, into);
    t.textContent = at.c;
    return t;
  };
  const solid = colour => ({ fill: colour, stroke: colour, 'stroke-width': OUT * 2, 'stroke-linejoin': 'round' });
  const mark = (dx, dy, attrs) => [0, 250].forEach(x => make('path', { d: `M${end + 20 + x + dx} ${foot - 30 + dy}l230 ${-430}h150l-230 430z`, ...attrs }, all));
  // behind everything: the dark rim round the face and its side; then the side; then the face
  const steps = 8;
  mark(DEPTH / 2, DEPTH / 2, solid(line));
  for (const at of places) for (let i = 0; i <= steps; i++) shape(all, at, DEPTH * i / steps, DEPTH * i / steps, { ...solid(line), 'stroke-width': OUT * 3.4 });
  mark(0, 0, { fill: slash });
  for (const at of places) {
    for (let i = steps; i > 0; i--) shape(all, at, DEPTH * i / steps, DEPTH * i / steps, solid(edge));
    shape(all, at, 0, 0, { fill: line, stroke: line, 'stroke-width': OUT * 1.9, 'stroke-linejoin': 'round' });
    shape(all, at, 0, 0, { fill, stroke: fill, 'stroke-width': 18, 'stroke-linejoin': 'round' });
  }
  parent?.appendChild(svg);
  return svg;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { titleLines, createTitleSign });
P.parts.titlesign = '0.36.0';
})();
