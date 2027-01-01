/* partmoor 0.57.0 settings | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* What the player chooses for himself: picture quality, loudness, a switch. The game lists every setting once; what was saved is
 * checked against that list, so an old or hand-edited save can never break a game. Whoever wants to know is told when one changes.
 * No screen of its own. Never throws after it is made.
 *
 * table: {name: one of
 *   { options: ['low', 'high'], usual: 'high' }   one of these words or numbers
 *   { range: [0, 1], usual: 0.8 }                 a number from the first to the second
 *   { usual: true }                               on or off
 * } */

const kindOf = (name, row) => {
  const { options, range, usual } = row || {};
  const fits = Array.isArray(options) ? v => options.includes(v)
    : Array.isArray(range) ? v => Number.isFinite(v) && v >= range[0] && v <= range[1]
    : typeof usual === 'boolean' ? v => typeof v === 'boolean' : null;
  if (!fits || !fits(usual)) throw new Error(`createSettings: "${name}" needs options, a range or true/false, with a usual that fits`);
  return { fits, usual };
};

/**
 * @param {object} table  see above
 * @param {object} o  save: what createSave gives (anything with get and set); without one the choices last until the page is closed.
 *                    key: the name they are saved under
 * @returns settings
 *   get(name)          what is in use: the player's choice, or the usual one. undefined for a name the table has not
 *   all()              {name: value} of every setting
 *   set(name, value)   true when taken; false, and nothing changes, when it does not fit the table
 *   reset(name)        back to the usual one; without a name, all of them
 *   on(name, fn, o)    fn(value, name) now and at every change; {now: false} waits for a change. Gives the function that ends it
 * Only what the player chose is saved, so a new usual value reaches everyone who never touched that setting.
 */
function createSettings(table, { save, key = 'settings' } = {}) {
  const rows = new Map(Object.entries(table).filter(([n]) => n !== '__proto__').map(([n, row]) => [n, kindOf(n, row)]));
  const heard = new Map(), values = new Map();
  const object = v => v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
  let chosen = {};                                   // what is in the save, names of other versions of the game included
  const read = () => { try { if (save) chosen = object(save.get(key, {})); } catch { /* keep what is here */ } };
  const write = () => { try { save?.set(key, chosen); } catch { /* this page only */ } };
  read();
  for (const [name, row] of rows) values.set(name, Object.hasOwn(chosen, name) && row.fits(chosen[name]) ? chosen[name] : row.usual);
  const call = (fn, name) => { try { fn(values.get(name), name); } catch (e) { console.error(e); } };
  const put = (name, value) => {
    if (values.get(name) === value) return;
    values.set(name, value);
    for (const fn of [...heard.get(name) || []]) if (values.get(name) === value) call(fn, name);   // one of them may have set it again
  };
  const settings = {
    get: name => values.get(name),
    all: () => Object.fromEntries(values),
    set(name, value) {
      if (!rows.get(name)?.fits(value)) return false;
      read(); chosen[name] = value; write();
      put(name, value);
      return true;
    },
    reset(name) {
      const names = name === undefined ? [...rows.keys()] : rows.has(name) ? [name] : [];
      read(); for (const n of names) delete chosen[n]; write();
      for (const n of names) put(n, rows.get(n).usual);
    },
    on(name, fn, { now = true } = {}) {
      if (!rows.has(name)) return () => {};
      const list = heard.get(name) || heard.set(name, new Set()).get(name), mine = (v, n) => fn(v, n);
      list.add(mine);
      if (now) call(mine, name);
      return () => { list.delete(mine); };
    },
  };
  return settings;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createSettings });
P.parts.settings = '0.57.0';
})();
