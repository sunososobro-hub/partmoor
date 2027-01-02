// 在這台電腦上開遊戲：npm start
import { serve } from '../test/partmoor/fingers.mjs';
console.log(`${(await serve(new URL('../site', import.meta.url).pathname)).url}（Ctrl+C 關掉）`);
