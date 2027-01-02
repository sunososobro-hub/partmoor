// Did this change build something the shared libraries already have? Run inside a game's git checkout.
//   node reuse-check.mjs --base origin/dev [--body "text of the pull request"]     (in GitHub Actions the text comes from the event)
// Only what is new counts: a pattern must appear more often after the change than before it, so moving code around is free.
// The way out is one line with a reason, in the pull request or a commit message:   自己寫 sound：<why the shared one does not fit>
import { execFileSync } from 'node:child_process'; import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';

/** part -> [what it looks like when somebody builds his own, what to say] */
export const SIGNS = {
  sound: [/new\s*\(?[^;\n]{0,60}AudioContext\b/g, '聲音'],
  menu: [/\b(?:function|class)\s+\w*PauseMenu\w*/g, '遊戲中的暫停選單'],
  input: [/\.requestPointerLock\s*\(|\bnipplejs\s*\.\s*create\b|\bnew\s+\w*Joystick\b/g, '搖桿或滑鼠鎖定'],
  room: [/\bnew\s+(?:WebSocket|WebSocketPair|RTCPeerConnection)\s*\(/g, '連線'],
  models: [/\bnew\s+(?:THREE\.)?GLTFLoader\b/g, '載模型'],
  particles: [/\bnew\s+THREE\.Points\s*\(/g, '煙塵水花'],
  crowd: [/\bnew\s+(?:THREE\.)?AnimationMixer\b/g, '會動的人（crowd 或 horde）'],
  save: [/\blocalStorage\s*\.\s*setItem\s*\(/g, '存檔'],
  imprint: [/\b(?:function|class)\s+\w*(?:[Ff]ootprint(?:Map|Field|Texture)|[Ss]now(?:Trail|Track|Deform)|[Tt](?:yre|ire)(?:Track|Trail)|DeformationField)\w*/g, '踩過留下的痕跡（腳印、輪胎痕）'],
  bakedlight: [/\blightMapNode\s*=(?!=)|\b(?:function|class)\s+\w*(?:[Ll]ightmap|[Bb]aked[Ll]ight)\w*/g, '套用預烤光照'],
  indoor: [/\b(?:function|class)\s+\w*(?:[Bb]rushed(?:Steel|Metal)|[Rr]oomProbe|[Rr]eflectionProbe|[Ff]loor(?:Reflection|Sheen))\w*/g, '室內金屬和地板的反射'],
  detail: [/\b(?:function|class)\s+\w*(?:[Dd]etail(?:Normal|Map|Texture|Layer|Noise)|[Tt]riplanar)\w*/g, '近看才出現的細節紋理'],
  underwaterview: [/\b(?:function|fn)\s+\w*[Cc]austics?\w*\s*\(/g, '水下光紋和水下畫面'],
  random: [/0x6D2B79F5|\b1831565813\b/gi, '有種子的亂數'],
  frontcam: [/\bgetUserMedia\s*\(/g, '開鏡頭'],
  cutout: [/\bImageSegmenter\b|\bSelfieSegmentation\b/g, '人像去背'],
  interact: [/\b(?:function|const)\s+\w*(?:[Pp]ickInteraction|[Nn]earestInteract)\w*/g, '附近能做什麼（一個動作鍵）'],
  share: [/\bnavigator\s*\.\s*(?:share|clipboard\s*\.\s*writeText)\s*\(/g, '分享或複製'],
  drive: [/\bfunction\s+(?:stepDrive|stepVehicle|driveCar|updateCar)\s*\(/g, '上車和駕駛'],
  ragdoll: [/\bfunction\s+(?:step|solve|simulate)Ragdolls?\s*\(|\bclass\s+\w*Ragdoll\w*|\bRAPIER\s*\.\s*init\b|\bnew\s+CANNON\s*\.\s*World\b/g, '跌倒翻滾、物理引擎'],
  shoal: [/\b(?:function|class)\s+(?:(?:create|make|update|animate)\w*(?:Fish|Manta|Shoal)\w*|(?:Fish|Manta)(?:Shoal|School|Flock)\w*)/g, '魚群、魟魚游動'],
  pictures: [/\bresizeQuality\s*:/g, '在旁邊開圖和縮圖'],
  scrub: [/\b(?:function|const)\s+(?:scrub|redact)\w*/g, '回報前清掉個資'],
  device: [/\bnavigator\s*\.\s*deviceMemory\b/g, '裝置分級'],
  stats: [/\.sendBeacon\s*\(/g, '匿名統計'],
  underwater: [/\b(?:function|const|class)\s+\w*(?:[Uu]nder[Ww]ater(?:Sound|Audio|Ambien)|[Bb]ubbles?Sound)\w*/g, '水下聲音'],
  rail: [/\b(?:function|class)\s+(?:(?:create|step|update|drive|place)\w*?(?:Tram|Train(?![a-z])|RailCar|Bogie)\w*|(?:Tram|Train(?![a-z]))(?:Controller|Motion|Physics)\w*)/g, '列車在軌道上跑'],
  bends: [/\b(?:function|class)\s+\w*(?:NextBend|BendAhead|CornerSpeed|CurveSpeed|RacingLine|(?:Ride|Drive|Corner)Assist)\w*/g, '前方的彎、建議時速、過彎輔助'],
  route: [/\b(?:function|class)\s+(?:\w*(?:find|plan|compute)(?:Route|ShortestPath|WayAlong)\w*|\w*Dijkstra\w*|\w*RoadGraph\w*|aStar\w*)/gi, '沿著路找路、導航剩多遠'],
  course: [/\b(?:function|class)\s+\w*(?:LapTimer|RaceTimer|RaceScore|CheckpointRace|LineCrossing)\w*/g, '沿路計時計分、跨線扣分'],
  assets: [/\br\/\$\{[^}\n]{1,60}\}\.json/g, '讀素材庫清單、備援和換檔'],
  drivepad: [/\b(?:function|class)\s+(?:\w*DrivePad\w*|\w*(?:Gas|Brake)Pedals?\w*|\w*Steer(?:ing)?Slider\w*)/g, '手機開車的方向滑桿和踏板'],
  spots: [/\b(?:function|const)\s+(?:locksRun|createRunLock|createRunLocker|findOverlaps|pickNear|pickBeside|spotBox|layoutBoxes)\b/g, '手機按鈕版面表、互蓋檢查、鎖定奔跑'],
  soundlist: [/\b(?:function|class)\s+(?:\w*SoundBanks?|\w*SoundList|soundBanks?|soundList)\b/g, '音效清單（代號對檔案、音量、距離）'],
  modelist: [/\b(?:function|class)\s+(?:\w*ModeList\w*|\w*ModeMenu\w*|\w*TitleMenu\w*)/g, '首頁的模式清單'],
  homepage: [/\b(?:function|class)\s+(?:create(?:Home|Title|Start)(?:Page|Screen)|(?:Home|Title)(?:Page|Screen)(?:Layout|Template))\b/g, '整個首頁（一份設定決定放什麼）'],
  enter: [/\b(?:function|class)\s+(?:(?:drop|raise|lift)Curtain|(?:create|show|update)Enter(?:ing|Cover|Curtain)|(?:combine|merge|weighted)Progress)\b/g, '首頁到進場（進度合併、進場遮罩）'],
  settings: [/\b(?:function|class)\s+(?:makeSettingsMatch\w*|(?:validate|sanitize)\w*Settings|SettingsContainer)\b/g, '玩家設定（照表檢查、存起來、改了通知）'],
  boardview: [/\b(?:function|class)\s+(?:(?:create|show|render)\w*(?:Leader|Score|Rank)\w*(?:Board|List|Table|Dialog|View)\w*|Leaderboard(?:View|Dialog|Screen|Panel)\w*)/g, '排行榜畫面'],
  sideways: [/\bdefineProperty\s*\(\s*window\s*,\s*['"]inner(?:Width|Height)['"]|\borientation\s*\??\.\s*lock\s*(?:\?\.)?\(|\b(?:function|class)\s+\w*(?:[Ff]orce[Ll]andscape|[Ss]ideways)\w*/g, '直拿也畫成橫的、鎖橫向'],
  seawaves: [/\b(?:function|fn|class)\s+\w*(?:[Gg]erstner|[Jj]onswap|[Oo]cean(?:FFT|Waves?|Spectrum)|[Ss]eaWaves?)\w*/g, '會起伏的海浪'],
  surf: [/\b(?:function|fn|class)\s+\w*(?:[Ss]hallowWater|[Ss]aintVenant|[Ss]wash|[Ss]horebreak|[Bb]reakingWaves?|[Ss]urfZone)\w*/g, '拍岸的浪（碎浪、沖上沙灘、濕沙）'],
  seaspray: [/\b(?:function|fn|class)\s+\w*(?:[Ss]ea[Ss]pray|[Ww]ave[Ss](?:plash|lam|pray)|[Ww]all[Ss](?:plash|pray)|[Rr]ock[Ss](?:plash|pray)|[Bb]reakwater[Ss]pray)\w*/g, '浪撞上堤防、礁石噴水花'],
  weatherstate: [/\b(?:function|class)\s+(?:(?:create|make)Weather(?:State|System|Controller|Machine)?|(?:step|update)(?:Weather|Wetness|SnowCover)|Weather(?:State|System|Controller|Machine))\b/g, '天氣狀態（慢慢變、地濕、積雪、閃電）'],
  weather: [/\bopen-meteo\.com\/v1\//g, '真實天氣和海浪資料（server/weather.js 加 weather）'],
  guard: [/\bfunction\s+(?:rateLimit|isRateLimited|checkRate(?:Limit)?)\s*\(/g, '後端限速、每日上限（server/guard.js）'],
};
/** kind of file -> where it belongs */
export const FILES = { model: [/\.(glb|gltf|fbx|obj)$/i, '模型檔'], audio: [/\.(mp3|ogg|wav|m4a)$/i, '音效檔'] };
// copies of the shared parts, other people's code, tools, tests and papers are not the game
const SKIP = /(^|\/)(partmoor|node_modules|vendor|lib|dist|tools?|scripts|tests?|docs?|\.[^/]+)\//i, CODE = /\.(m?js|ts|tsx|jsx|html)$/i;
export const isGame = f => !SKIP.test(f);
/** Names that were given a reason: "自己寫 sound：…" or "own sound: …", at least four characters of reason. */
export function reasons(text) { const out = new Set(); for (const m of String(text || '').matchAll(/(?:自己寫|\bown)\s+([a-z]+)\s*[:：]\s*([^\s<].{3,})/gi)) out.add(m[1].toLowerCase()); return out; }

/** @param files [{path, before, after}] with the whole text, or null where the file did not exist  @returns [{name, what, where}] */
export function findNew(files) {
  const found = [];
  for (const [name, [sign, what]] of Object.entries(SIGNS)) {
    let more = 0; const where = [];
    for (const f of files) { if (!CODE.test(f.path) || !isGame(f.path)) continue; const n = t => (t?.match(sign) || []).length, d = n(f.after) - n(f.before); more += d; if (d > 0) where.push(f.path); }
    if (more > 0) found.push({ name, what, where });
  }
  for (const [name, [sign, what]] of Object.entries(FILES)) { const where = files.filter(f => f.before === null && f.after !== null && sign.test(f.path) && isGame(f.path)).map(f => f.path); if (where.length) found.push({ name, what, where }); }
  return found;
}

/** What this pull request (or --base) changes: {files: [{path, before, after}], gone, body, log}. `wanted(path)` picks the files whose text is read. */
export function readChange(wanted, media = () => false) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? '' : process.argv[i + 1] || ''; }, git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request : null, base = git('merge-base', arg('base') || event?.base.sha || 'origin/main', event?.head.sha || 'HEAD').trim(), head = event?.head.sha || 'HEAD';
  const show = (r, f) => { try { return git('show', `${r}:${f}`); } catch { return null; } };
  // -z and no rename detection: a moved file shows up as one gone and one new, and cancels out
  const rows = git('diff', '--name-status', '--no-renames', '-z', base, head).split('\0'), gone = new Set(), files = [];
  for (let i = 0; i + 1 < rows.length; i += 2) { const [s, path] = [rows[i], rows[i + 1]]; if (media(path)) { if (s === 'D') gone.add(path.split('/').pop()); files.push({ path, before: s === 'A' ? null : '', after: s === 'D' ? null : '' }); } else if (wanted(path)) files.push({ path, before: s === 'A' ? null : show(base, path), after: s === 'D' ? null : show(head, path) }); }
  return { files, gone, media, said: [arg('body'), event?.body, git('log', '--format=%B', `${base}..${head}`)].join('\n') };
}

function main() {
  const { files, gone, media, said: words } = readChange(f => CODE.test(f) && isGame(f), f => Object.values(FILES).some(([s]) => s.test(f))), said = reasons(words), found = findNew(files.filter(f => !(f.before === null && media(f.path) && gone.has(f.path.split('/').pop()))));
  const bad = found.filter(f => !said.has(f.name)); for (const f of found) console.log(`${said.has(f.name) ? '有寫理由' : '✗ 沒寫理由'}  ${f.name}（${f.what}）：${f.where.slice(0, 5).join('、')}${f.where.length > 5 ? ` 等 ${f.where.length} 個` : ''}`);
  if (!bad.length) return console.log(found.length ? 'reuse: ok' : 'reuse: ok，沒有自己重做的東西');
  console.log(`\n共用倉庫可能已經有了：https://github.com/sunososobro-hub/partmoor/blob/main/PARTS.md\n程式用 partmoor，模型和音效放 meshmoor。真的不適合，在 PR 內文加一行（改完內文會自動重跑）：\n${bad.map(f => `自己寫 ${f.name}：<為什麼現成的不行>`).join('\n')}`); process.exit(1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
