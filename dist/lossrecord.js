/* partmoor 0.48.0 lossrecord | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* What the game was doing when it broke, such as a graphics card taken away: a phone gives a word or two and after a reload nothing
 * is left. Keeps the last minute of memory numbers, the last few things noted (shaders, say) and errors, and writes one record on
 * close(). Every text goes through `clean` before it is kept. Stays on this device; nothing is sent.
 * Touches no three.js: the game reads its own numbers. Never throws after it is made. */

const LOSSRECORD_DEFAULTS = {
  everySeconds: 5,     // between two rows of memory
  rows: 12,            // kept: a minute
  marks: 6,
  errors: 3,
  textLength: 200,
};

const isLoss = v => !!v && typeof v === 'object' && typeof v.text === 'string' && typeof v.short === 'string' && Number.isFinite(v.at);

/**
 * @param {string} game  the record is kept as "game-lost"
 * @param {object} opts  LOSSRECORD_DEFAULTS, plus
 *   clean    required: takes personal things out of a text, (text, length) => text; use scrubText
 *   read     () => an object of numbers such as {textureMB, geometryMB}, or null when they cannot be read
 *   state    () => a few words about what is being played and how it is drawn
 *   log      what createStartLog gave, so the record says how the start before ended
 *   storage  something like localStorage, or null
 * @returns
 *   last             the record kept from before, {at, short, text, facts}, or null
 *   play(seconds)    once per frame, seconds since the frame before
 *   mark(name)       something worth knowing was just done, such as a shader compiled
 *   noteError(error) an error that may be the cause of what comes after; the same one counts once
 *   facts(why)       the numbers and cleaned texts as they are now, for a report
 *   close(reason)    it happened: makes, keeps and returns the record. The first call counts
 */
function createLossRecord(game, opts = {}) {
  if (!game) throw new Error('createLossRecord needs the name of the game');
  if (typeof opts.clean !== 'function') throw new Error('createLossRecord needs clean (Partmoor.scrubText)');
  const o = { ...LOSSRECORD_DEFAULTS, ...opts }, key = `${game}-lost`;
  const box = o.storage !== undefined ? o.storage : (() => { try { return globalThis.localStorage || null; } catch { return null; } })();
  const last = (() => { try { const v = JSON.parse(box.getItem(key)); return isLoss(v) ? v : null; } catch { return null; } })();
  const rows = [], marks = [], errors = [];
  let seconds = 0, rowAt = 0, peak = null, made = null;

  const clean = v => { try { return String(o.clean(String(v), o.textLength) ?? ''); } catch { return ''; } };
  const push = (list, one, most) => { list.push(one); while (list.length > most) list.shift(); };
  const whole = () => Math.round(seconds);

  function memory() {
    try {
      const got = Object.entries(o.read() ?? {}).filter(([k, v]) => /^[A-Za-z][A-Za-z0-9]{0,23}$/.test(k) && Number.isFinite(v)).slice(0, 12);
      return got.length ? Object.fromEntries(got.map(([k, v]) => [k, Math.round(v * 10) / 10])) : null;
    } catch { return null; }
  }
  function look() {
    const now = memory();
    if (now) { peak ??= {}; for (const [k, v] of Object.entries(now)) peak[k] = Math.max(peak[k] ?? v, v); }
    return now;
  }
  /** three.js gives {api, message, reason}; anything else that is thrown has a message or is one */
  function describe(reason) {
    try {
      const { api, message, reason: word } = reason ?? {}, text = String(message ?? reason);
      return clean(api ? `${api}${word ? ` ${word}` : ''}：${text}` : text);
    } catch { return ''; }
  }
  function before() {
    try {
      const l = o.log?.last;
      if (!l) return null;
      return { step: clean(l.step), seconds: Math.round(l.seconds) || 0, cutOff: !!l.open, fails: Math.round(l.fails) || 0, about: clean(l.about), note: clean(l.note) };
    } catch { return null; }
  }
  function facts(why) {
    const now = look(), first = why === undefined ? '' : describe(why);
    return {
      second: whole(), memory: now, peak: peak && { ...peak },
      rows: rows.map(([at, m]) => [at, m && { ...m }]),
      marks: marks.map(m => [...m]),
      errors: [...(first ? [first] : []), ...errors.map(([, text]) => text)],
      before: before(),
    };
  }
  const say = m => m ? Object.entries(m).map(([k, v]) => `${k} ${v}`).join('、') : '讀不到';
  const list = some => some.map(([at, text]) => `第 ${at} 秒 ${text}`).join('、') || '沒有';

  return {
    last,
    play(dt) {
      seconds += Math.min(1, Math.max(0, dt || 0));   // a page that comes back from behind has one very long frame
      const due = !rows.length || seconds - rowAt >= o.everySeconds;
      const now = look();   // every frame: the highest is often between two rows
      if (due) { rowAt = seconds; push(rows, [whole(), now], o.rows); }
    },
    mark(name) { const text = clean(name); if (text) push(marks, [whole(), text], o.marks); },
    noteError(error) { const text = describe(error); if (text && !errors.some(([, t]) => t === text)) push(errors, [whole(), text], o.errors); },
    facts,
    close(reason) {
      if (made) return made;
      const why = describe(reason) || '不知道', f = facts();
      let words = []; try { words = [...(o.state?.() ?? [])].map(clean).filter(Boolean); } catch { /* the rest is still worth telling */ }
      const front = typeof document === 'undefined' ? '' : document.visibilityState === 'visible' ? '頁面在前面' : '頁面在背景';
      const now = [`第 ${f.second} 秒`, ...words];
      const b = f.before;
      made = {
        at: Date.now(),
        short: [...now, f.memory && say(f.memory), why].filter(Boolean).join('｜'),
        facts: { ...f, errors: [why, ...f.errors.filter(e => e !== why)], state: words },
        text: [
          '=== 畫面斷掉的紀錄 ===',
          `時間：${new Date().toISOString()}`,
          `原因：${why}`,
          `當下：${[...now, front].filter(Boolean).join('｜')}`,
          `用量：${say(f.memory)}`,
          `最高：${say(f.peak)}`,
          `最後做的事：${list(marks)}`,
          `之前的錯誤：${list(errors)}`,
          `上次開場：${b ? `${b.step} ${b.seconds} 秒，${b.cutOff ? '突然斷掉' : '正常離開'}${b.note ? `，${b.note}` : ''}` : o.log ? '沒有紀錄' : '沒接'}`,
          '用量紀錄：',
          ...f.rows.map(([at, m]) => `第 ${at} 秒 ${say(m)}`),
        ].join('\n'),
      };
      try { box?.setItem(key, JSON.stringify(made)); } catch { /* full or blocked: it is still on the page */ }
      return made;
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { LOSSRECORD_DEFAULTS, createLossRecord });
P.parts.lossrecord = '0.48.0';
})();
