// 把 partmoor 的零件複製進來，並記下是哪一版：npm run parts -- ../partmoor（partmoor 要先 git pull 到最新的 main）
import { execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { GAME } from '../site/config.js';
const here = fileURLToPath(new URL('../', import.meta.url)), from = path.resolve(process.env.INIT_CWD || '.', process.argv[2] || '../partmoor');
const copy = (to, parts) => execFileSync(process.execPath, [path.join(from, 'scripts/vendor.mjs'), path.join(here, to), ...parts], { stdio: 'inherit' });
copy('site/partmoor', [...GAME.parts, 'loader']);
copy('test/partmoor', ['fingers']);   // 測試工具，不跟遊戲一起上線
const pin = readFileSync(path.join(here, 'site/partmoor/VERSION'), 'utf8').split('\n')[1], file = path.join(here, 'site/config.js'), text = readFileSync(file, 'utf8');
const now = text.replace(/\bpin: (?:null|'[0-9a-f]{40}')/, `pin: '${pin}'`);
if (!now.includes(pin)) throw new Error('site/config.js 裡找不到 pin: 那一行');
writeFileSync(file, now); console.log(`pin: ${pin}`);
