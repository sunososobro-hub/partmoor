# 房間、排行、統計、分享、斷線退單機（`src/net/`）

零件：`room` `follow` `board` `boardview` `stats` `share` `report` `online` `scrub` `weather`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 分享

```js
shareButton.onclick = async () => { const r = await Partmoor.shareIt({ title, text, url }); if (r === 'copied') caption.say('已複製'); };   // 要直接寫在點擊裡，前面不能先等別的
```

## 連線房間

一個人的瀏覽器算遊戲（房主），或大家各自算同一套步驟，都可以：這裡只負責傳話和管人。

```js
const room = Partmoor.createRoom({ url: '/room', code: Partmoor.makeCode(), create: true, on: {
  ready(r) {}, players(r) {}, message(data, from) {}, waiting(tries) {}, closed(why) {} } });   // why：none full shut taken old kicked moved lost bye busy idle flood
room.send({ jump: 1 }, 'host');   // 'others' 'all' 'host' 或玩家號碼
room.shut();                      // 開打後不收新的人，斷線的還是回得來
room.now();                       // 大家一樣的時間
```

後端要一個 Worker 加 Durable Object，寫法在 `server/room.js` 開頭。wrangler 設定要有 `durable_objects` 綁定 `ROOM` 和 `new_sqlite_classes: ["Room"]`。房主斷線會先保留 60 秒，回不來才換下一位；要不要接手算遊戲由遊戲決定。

只想用免費額度，再加總管 `server/gate.js`（綁定 `GATE`，也要列進 `new_sqlite_classes`）：房間一次領 100 個請求的份，用完再領，總管不給就收房（`busy`）。`idleMs` 沒人說話多久就收房（`idle`），`strikes` 連續幾秒超量就斷線（`flood`），這三個預設都關。`readUsage` 給每天的房數、訊息數、秒數，沒有 IP 和房號。

```js
const mine = Partmoor.createSender(), other = Partmoor.createFollower();   // 公尺、弧度、毫秒
const news = mine.step(now, { x, z, turn }, farAway); if (news) room.send(news);   // 每格叫，多半回 null
other.push(now, data);                                                     // 收到訊息
const at = other.step(now, seconds);                                       // 每格叫：{ x, z, turn, speed }
```

## 排行榜

```js
const list = Partmoor.createBoard({ game: 'my-game' });
list.start();                                                 // 一局開始
const r = await list.send(83500, { name: '阿明' });            // 一局結束：{ rank, me, top, total }，連不上是 null
// functions/api/board.js
import { board } from '../_lib/partmoor-board.js';
export const onRequest = ({ request, env }) => board(request, env.DB, { games: { 'my-game': { best: 'low', range: [30000, 3600000], seconds: ms => ms / 1000 } } });
```

### 畫面（`boardview`）

`board` 只管送收，畫面用它：

```js
const view = Partmoor.createBoardView({ board: list, format: ms => (ms / 1000).toFixed(1) + ' 秒' });
view.show(score, list.send(score, { name: view.name }));   // 一局結束：送出中 → 名次、前幾名、填名字；關掉時得到 { name, answer }
view.list();                                               // 首頁只看前幾名
```

- `show(score, sent, extra)`：`extra` 是這一局的附加資料，只交給 `format(score, extra)`。名字沒填按略過，`name` 是 `null`。
- 名字記在 `partmoor-name`（`slot` 可換），`view.name` 讀得到。遊戲自己要擋的字給 `allow(name)`；字串都在 `text` 可換；`top` 列幾名（後端給多少才有多少）、`maxLength` 要跟後端的 `nameLength` 一樣。
- 顏色在 `:root` 或任何外層設：`--pm-board-bg` `--pm-board-text` `--pm-board-line` `--pm-board-accent` `--pm-board-accent-text` `--pm-board-shade` `--pm-board-mine` `--pm-board-field` `--pm-board-field-text` `--pm-board-z`。
- 手機鍵盤出來時視窗縮到看得到的範圍（`visualViewport`）；太矮就只留名字欄和按鈕。不自動對焦，鍵盤不會自己跳出來。
- 畫面轉 90 度畫時（`docs/control.md` 的「轉橫時的約定」），鍵盤在畫面的一側：視窗讓開那一側，高度不縮。
- 遊戲要加自己的按鈕（例如複製成績）：`show()` 之後加進 `view.element.querySelector('form')`。

不用 `boardview`、自己畫的話：名字是陌生人打的，放上網頁要用 `textContent`。成績由玩家的瀏覽器回報，認真改程式的人擋不掉，不要拿來發獎。

## 回報問題

```js
const r = await Partmoor.createReport().send(data, note);     // 玩家按了按鈕才叫：{ code } 或 { error }
// functions/api/report.js
import { report } from '../_lib/partmoor-report.js';
export const onRequest = ({ request, env }) => report(request, env.DB, { game: 'my-game', clean });
```

`clean(data, note)` 由遊戲寫：列出准存的欄位，回傳 `{ data, note, kind }`。沒有讀取的網址，看資料用資料庫自己的工具。

`clean` 可以用 `scrub` 寫，頁面和伺服器用同一份（`src/net/scrub.js` 沒有 import，複製成 `functions/_lib/partmoor-scrub.js`）：

```js
import { scrubText, scrubNumber, scrubList, scrubFields } from '../_lib/partmoor-scrub.js';
const clean = (data, note) => {
  const kept = scrubFields(data, { version: v => scrubText(v, 40), fps: v => scrubNumber(v, { max: 1000 }), errors: v => scrubList(v) });
  return kept.version ? { data: kept, note: scrubText(note), kind: kept.errors?.[0]?.replace(/\d+/g, 'N') ?? '' } : null;
};
```

- 只有列出名字的欄位會留下；自由文字一律過 `scrubText`。`scrubNumber` 不看數字的意思，只給確定是計數、量測的欄位。
- 清得掉：網址（只留遊戲檔名和行號）和參數、`password=` 這類值、cookie、信箱、座標、IP、電話等 6 位以上數字、長代號、電腦上的使用者資料夾名。
- **清不掉**：人名、文字寫的地址、沒有標名字的整數座標或單一兩位小數、`(at)` 這種改寫的信箱。不要把玩家打的字放進自動送出的欄位。
- 寧可多清：例如空格隔開、合起來 6 位以上的兩個數字也會變成 `#`。

要附畫面：`send(data, note, shot)`，`shot` 是 JPEG 的 data URL；伺服器要給 `shotBytes`，不給就不收。按鈕旁要寫明會送畫面。

## 真實天氣（`weather`）

給經緯度，回那片海現在的風和浪，或那塊地的氣溫和積雪。不畫東西、不寫死地點。

```js
const online = Partmoor.createOnline();                       // 跟排行榜共用一個就好
const sea = Partmoor.createWeather({ kind: 'sea', online, fallback: { windSpeed: 5, windFrom: 45, fetch: 100, swellHeight: 1, swellPeriod: 8, swellFrom: 90 } });
sea.look(lat, lon);                                           // 每格叫也行：同一格、一小時內不再問
const now = sea.step(dt);                                     // 慢慢變過去，名字和單位就是海浪零件吃的
label.hidden = !sea.live;                                     // false = 遊戲自己的預設值，不是即時
const hill = Partmoor.createWeather({ kind: 'land', online, fallback: { temperature: 2, elevation: 3000, snowDepth: 0, freezingHeight: 4500 } });
Partmoor.temperatureAt(hill.step(dt), 3952);                  // 換到別的高度：每上升 1000 公尺冷 6.5 °C
// functions/api/weather.js（複製 server/guard.js、server/weather.js，綁定 D1：DB；資料表會自己建）
import { guard } from '../_lib/partmoor-guard.js'; import { weather } from '../_lib/partmoor-weather.js';
export async function onRequestGet({ request, env }) {
  const no = await guard(request, env.DB, { game: 'my-game', what: 'weather', perMinute: 30, perDay: 10000 }); if (no) return no;
  return weather(request, env.DB, { game: 'my-game', allow: (lat, lon) => lat > 21 && lat < 26.5 && lon > 118 && lon < 123 });   // 遊戲沒有的地方不給問
}
```

| `kind` | 名字（`fallback` 列了哪些就回哪些） |
|---|---|
| `sea` | `windSpeed` `gust`（10 公尺高，m/s）、`windFrom`、`fetch`（吹送距離 km）、`waveHeight`（合計）、`swellHeight`（m）、`swellPeriod`（s）、`swellFrom`、`windWaveHeight` `windWavePeriod` `windWaveFrom` |
| `land` | `temperature`（°C）、`elevation`（這個氣溫所在的高度 m）、`snowDepth`（m）、`snowfall`（過去一小時 cm）、`freezingHeight`（0 °C 的海拔 m） |

- **方向都是「從哪來」**，正北 0 度、順時針；Open-Meteo 的風和浪本來就是這樣，不用換。
- `fetch` 不在資料裡，是用風速和風浪高度照 JONSWAP 成長關係反推的（`fetchFor`，夾在 1 到 1000 km）。`swellPeriod` 是譜峰週期；模型沒有就用平均週期，會短一點。
- 第一次也是從預設值慢慢變（`easeSeconds`）；載入畫面後面想直接到位叫 `jump()`。
- `missing` 是模型沒給、用預設值補的名字；`at` 是資料的時間；`place` 是實際取值的格子，岸邊會在外海。
- **雪深很粗**：是模型格子（5～25 km）的平均，山頂有雪、格子沒雪很常見。雪線建議看 `freezingHeight` 或 `temperatureAt`，`snowDepth` 只當參考。

### 會打外面幾次

- 一格海一小時 2 次（浪一次、風一次），一格陸地 1 次，跟玩家人數無關。一天最多 `48 × 海的格數 + 24 × 陸地的格數`。
- 岸邊的格子沒有浪：第一次往外找，每圈 8 次、最多 3 圈（`+8`、`+16` 或 `+24`），找到就記住；整片沒有海的一週才再找一次（25 次）。
- 不管上面算出多少，**每款遊戲一天不超過 `outsidePerDay`（2000）**：先在資料庫扣，扣不到就不打。一次問 8 格算 8 次。到了就回預設值，UTC 0 點重算。
- 外面出錯或太慢：所有地點停 10 分鐘才再試一次，最壞一天 144 次失敗。這段時間給 3 小時內的舊資料，再舊就是預設值。
- Open-Meteo 免費版是每天 10,000 次、每小時 5,000 次、每分鐘 600 次，同一個 Cloudflare 帳號的遊戲合計；四款以上要把 `outsidePerDay` 調低。
- 自己這邊：每位玩家每格每小時 1 次 Worker 請求、讀 2 列 D1。

### 來源標示和商用限制

- 資料是 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，**顯示或用到的地方旁邊要有連結**。`source` 給文字、網址和授權網址，沒有即時資料時是 `null`：

```html
<a href="https://open-meteo.com/">Weather data by Open-Meteo.com</a>（<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>，數值經取整、換高度與平滑）
```

- **免費版限非商用**：有廣告或訂閱就算商用（[條款](https://open-meteo.com/en/terms)）。商用要買方案，把 `key`（放加密環境變數）、`seaUrl`、`landUrl` 傳給 `weather`；這裡不放金鑰。
- 條款和額度是 2027-01-01 查的，會變。不能拿來航海或判斷登山安全。

## 統計

```js
const stats = Partmoor.createStats({ game: 'my-game' });
stats.event('start'); stats.event('end', 'win'); stats.playing(true);
```

**最省事：`auto: true`，遊戲什麼都不用叫。** 有人碰畫面才算在玩（停手 30 秒就停錶），玩滿 10 秒算一場，程式出錯也會記。想知道「有沒有玩完」再自己加一行 `stats.event('end', 'win')`。

**很多款遊戲收在同一個地方：** 一個網站放後端，`games` 列出所有遊戲，其他遊戲把 `url` 指過去（`createStats({ game, url: 'https://…/api/ev', auto: true })`），跨網站也送得到。站長自己的遊戲已經有這個網站：照 jovenven 的 README「自己的遊戲接統計」加兩行就好。`overview(request, env.DB, env.STATS_TOKEN)` 一次給出每一款的人數、有玩、玩完、停留、回訪、出錯次數。

後端跑在遊戲自己的 Cloudflare 上，**第一次要部署，之後改後端也要**。

想知道玩家在哪一步離開：伺服器設定加 `steps: ['load', 'home', …]`（`events` 要含 `'step'`），遊戲走到時叫 `stats.event('step', 'home', performance.now())`，每次造訪最後到哪一步記在 `pm_last`。

### 漏斗

步驟名稱由遊戲取，前後端用同一份清單（一個沒有其他引入的檔，兩邊各自引入）：

```js
// steps.js
export const STEPS = ['load', 'home', 'press', 'in', 'end'];

// 遊戲
const stats = Partmoor.createStats({ game: 'my-game', steps: STEPS, stay: { from: 'home', to: 'press' }, hosts: ['my-game.pages.dev'] });
stats.step('load');                              // 走到哪就叫哪一步；重複叫只記第一次
stats.watch(() => started && !menuOpen);         // 有人在碰、遊戲也在跑，才算遊玩時間

// functions/api/ev.js
collect(request, env.DB, { games: ['my-game'], events: ['start', 'end', 'step', 'stay'], steps: STEPS });
```

- `step(name)`：一次開頁每步只送一次，值是開頁後的毫秒，當場送出。不在 `steps` 裡的不送。
- `stay`：走到 `from`、還沒走到 `to` 就切走或關掉，送一次停了多久（分段的標籤加毫秒）。切回來再按開始的也算在內。
- `watch(isOn)`：停手 `idleMs`（30 秒）就停錶。之後叫 `playing(on)` 就改回由遊戲說了算。
- `hosts`：名單以外的網址（本機、預覽站）、自動操作或無頭瀏覽器、網址有 `?debug`，都記成 `dev=1`；自己給了 `dev` 以它為準。要單獨用判斷是 `isTestTraffic(hosts)`。

查詢範本（Cloudflare 後台 → D1 → Console；把 `my-game` 換掉；`dev=0` 只看玩家）。最後停在哪一步：

```sql
SELECT l.step 最後一步, sum(v.mob=1) 手機, sum(v.mob=0) 電腦, count(*) 全部
FROM pm_last l JOIN pm_visit v ON v.game=l.game AND v.id=l.id
WHERE l.game='my-game' AND v.dev=0 AND v.day>=date('now','-13 days')
GROUP BY l.step ORDER BY 全部 DESC;
```

每一步平均幾秒（`VALUES` 照 `steps` 的順序填；`比上一步多幾秒` 是兩個平均相減，走到兩步的不是同一批人，樣本小時只看大概，也可能是負的）：

```sql
WITH s(i,step) AS (VALUES (1,'load'),(2,'home'),(3,'press'),(4,'in'),(5,'end')),
a AS (SELECT label, sum(n) n, sum(total)/sum(nv)/1000 secs FROM pm_event
  WHERE game='my-game' AND dev=0 AND name='step' AND day>=date('now','-13 days') GROUP BY label)
SELECT s.step 步驟, coalesce(a.n,0) 次數, round(a.secs,1) 開頁後平均秒, round(a.secs-lag(a.secs) OVER (ORDER BY s.i),1) 比上一步多幾秒
FROM s LEFT JOIN a ON a.label=s.step ORDER BY s.i;
```

首頁停了多久還沒按開始：

```sql
SELECT label 停留, sum(n) 次數, round(sum(total)/sum(nv)/1000,1) 平均秒
FROM pm_event WHERE game='my-game' AND dev=0 AND name='stay' AND day>=date('now','-13 days')
GROUP BY label ORDER BY 平均秒;
```

### 裝後端

1. 複製 `server/stats.js` 到遊戲的 `functions/_lib/partmoor-stats.js`。
2. 建一個 D1 資料庫，綁定名稱 `DB`。資料表會自己建，多款遊戲可以共用同一個。
3. 設加密環境變數 `STATS_TOKEN`。
4. 加兩個檔：

```js
// functions/api/ev.js
import { collect } from '../_lib/partmoor-stats.js';
export const onRequestPost = ({ request, env }) => collect(request, env.DB, { games: ['my-game'], events: ['start', 'end'] });

// functions/api/stats.js
import { report } from '../_lib/partmoor-stats.js';
export const onRequestGet = ({ request, env }) => report(request, env.DB, env.STATS_TOKEN);
```

不收 IP、姓名、瀏覽器特徵，也不用 cookie。瀏覽器裡存一個亂數裝置代號（`stats-<game>-device`，存不了就不帶），報表的 `people` 才算得出幾個人、每人幾次、回訪幾人、每人遊玩時間平均和中位數；舊資料表會自己補欄 `u`，舊資料不動。國家只留 Cloudflare 給的兩碼代號。自己測試時網址加 `?nostats=1`，那台裝置就不再計入，`?nostats=0` 恢復。

## 用現成還是自己寫（2026-12）

- **排行榜畫面（`boardview`）：自己寫。** 現成的排行榜畫面都綁框架或綁自家後端，這裡只要接 `board` 的回應。

- **真實天氣（`weather`）：資料用 [Open-Meteo](https://open-meteo.com/)，接的程式自己寫。** 免金鑰、風浪和湧浪分開給。它的官方套件是解二進位格式用的，這裡要的是快取、上限、往外海找和慢慢變。備案是中央氣象署的浮標觀測（要申請金鑰），沒接。

- **統計：自己寫。** Cloudflare Web Analytics 免費，但還不支援自訂事件，看不到「有沒有開打、玩完沒」。只想看瀏覽量的話用它就好。
- **連線：自己寫。** PartyKit 接近，但多綁一套部署工具；這裡只要一個檔。
- **限速和每日上限（`guard`、`online`）：自己寫。** Cloudflare 的限速規則在免費方案只有短時間的次數，Worker 的 Rate Limiting binding 也只有 10 秒和 60 秒，都沒有「全部人一天多少」；計數放 D1、合併著寫，約 50 次請求寫一列。

## 已經踩過的坑

- 天氣的格子過期那一刻，同時來的人會各問一次外面：`weather` 在資料庫搶到那一列的才去問，其他人先拿舊的。只在記憶體記的話，每個 Worker 分身各問一次。
- 站在兩格的邊界上來回走，每一步都算換地方：`weather` 要走過邊界一段（0.2 格）才算；伺服器有問題時換地方也不重問。
- 風向從 350 度變到 20 度，直接內插會繞一大圈：方向走短的那邊。切到背景再回來的長時間差也不能讓數字跳過去。
- 漏斗的步驟重複送、開著沒人碰也算在玩、自動測試算成玩家：每款遊戲各寫一次就各錯一次，收進 `stats`（`step`、`watch`、`hosts`）。
- 清個資只換掉控制字元：藏在信箱、電話中間的零寬字元會把它切開漏掉一半，全形和 `%40` 認不出：`scrub` 先拿掉看不見的字、轉半形、解開百分號。
- 排行榜每開一局都把留著的局號整張比一次，局數越多越貴：改成只看過期的；總人數超過 500 人一分鐘才數一次。房間連上就被踢會一直重連：撐過 5 秒（`steadyMs`）才把重試次數還回去。上限和清單看 [docs/quota.md](quota.md)。
- 統計每個事件寫一列會吃光免費額度：30 秒一包，按天加總。
- 陌生人亂送事件名稱灌爆資料表：只收名單上的，標籤種類有上限。
- 查統計的金鑰放在網址會留在紀錄裡：只收標頭。
- 斷線重連變成新玩家、房主換人：`room` 給每個位子一把鑰匙，回來還是同一號。
- 房間睡著再醒，記憶體裡的訊息數歸零，總管就一直多扣：`room` 把數字記在每條連線上，睡醒還在。
- 額度滿了直接回 503，瀏覽器看不到原因，一直重連反而更花額度：`room` 先接起來說 `busy` 再關，遊戲就不再試。
- 房間數滿了，拒絕開新房時連要回舊房的人也擋 30 秒：只有整天額度用完才記住「滿了」。
- 別人的位置只用滑的追，跑步時永遠落後半公尺多：`follow` 先照速度帶著走，再修正誤差。
- 同一局成績同時送兩次都算數：`board` 讀出和刪掉那一局是同一個動作。
- 關掉分享視窗跳出「分享失敗」：那是玩家自己關的，`shareIt` 回 `closed`。
- 手機鍵盤蓋住下半頁，置中的小視窗連按鈕一起被蓋掉；中文選字時按 Enter 就把半個名字送出：`boardview` 照 `visualViewport` 擺、名字欄放在清單上面，選字中的 Enter 和 Esc 不算。
- 畫面轉 90 度畫時 `visualViewport` 講的仍是直的網頁，照它定框表單會跑出畫面：`boardview` 轉過時換算成畫面座標。
