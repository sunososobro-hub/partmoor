// Whose work is in which file, and under which licence, out of NOTICE. Used by build.mjs (the second line of dist/<part>.js), vendor.mjs and the tests.
// A text in NOTICE begins with a line that says which files it is about ("src/… (and dist/<part>.js): …"), then an empty line, then the name of the licence.
// One whose full text is not in NOTICE itself says "Full text: vendor/<name>.LICENSE" in the next line; that file goes wherever NOTICE goes.

const KNOWN = [
  { name: 'MIT', first: /^(The )?MIT License( \(MIT\))?$/, text: /THE SOFTWARE IS PROVIDED "AS IS"/, inside: true },
  { name: 'Apache-2.0', first: /^Apache License, Version 2\.0$/, text: /Apache License\s+Version 2\.0, January 2004[\s\S]+9\. Accepting Warranty or Additional Liability\.[\s\S]+END OF TERMS AND CONDITIONS/ },
];

/** about: the first line; who: the line with the copyright; licence; file: where the full text is, '' when it is in NOTICE. read(path): a file of this
 *  repository. Stops at a licence nobody here knows, and where the full text is missing */
export function readNotices(read) {
  return read('NOTICE').split(/^(?=.*(?:src|vendor)\/.*: )/m).slice(1).map(t => {
    const about = t.slice(0, t.indexOf('\n\n')), first = t.slice(about.length).trim().split('\n')[0].trim(), known = KNOWN.find(k => k.first.test(first)), what = about.slice(0, 80);
    if (!known) throw new Error(`NOTICE, "${what}…": no licence this knows ("${first}")`);
    const file = t.match(/^Full text: (vendor\/[\w-]+\.LICENSE)\b/m)?.[1] ?? '';
    if (!known.inside && !file) throw new Error(`NOTICE, "${what}…": ${known.name} needs a line "Full text: vendor/<name>.LICENSE"`);
    let full = t; if (file) try { full = read(file); } catch { throw new Error(`NOTICE, "${what}…": ${file} is missing`); }
    if (!known.text.test(full)) throw new Error(`${file || `NOTICE, "${what}…"`}: not the full text of ${known.name}`);
    return { about, who: t.match(/^Copyright .+$/m)[0], licence: known.name, file };
  });
}
/** The lines for the top of dist/<part>.js: one for each licence, '' when all of it is ours */
export function owed(notices, part) {
  const mine = notices.filter(n => n.about.includes(`dist/${part}.js`)), groups = new Map();
  for (const n of mine) { const k = `${n.licence}|${n.file}`; groups.set(k, [...groups.get(k) ?? [], n]); }
  return [...groups.values()].map(g => `/* with work of others, ${g[0].licence}: ${[...new Set(g.map(n => n.who))].join('; ')}. ${g[0].file ? `Changed here: see NOTICE. Full text: ${g[0].file}` : 'Full text: NOTICE'} in that repository */\n`).join('');
}
