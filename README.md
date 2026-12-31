# partmoor

Small shared parts for browser games: screen shape, controls, buttons, loading screen, online settings, outdoor and indoor lighting, models from the shared library, pause, automatic picture quality, anonymous play counts, 3D sound, big animated armies, dust and spray, rain, water, the view under water, grass, online rooms, high scores, saves, repeatable chance, the main loop, captions, a corner panel for numbers, sharing, warming up the graphics card, frame timing, work spread over frames, a steady frame rate for phones, a note of how far the last start got. No framework. Code comments are in English; this page is in Traditional Chinese.

**做遊戲的代理先看 [PARTS.md](PARTS.md)**：我要做什麼、用哪個零件、模型去哪找。開新遊戲看[最短清單](docs/shared-inventory.md#開新遊戲最短清單)。

網頁遊戲共用零件。每款遊戲都要、又跟玩法無關的東西放這裡，修一次，大家都用到。遊戲只拿自己要的那幾個檔。

| 零件 | 做什麼 | 底子 |
|---|---|---|
| `screen` | 分得出電腦、手機直拿、手機橫拿，轉向時通知遊戲；算出適合這個形狀的視角 | 自己寫 |
| `input` | 手機搖桿和拖曳轉頭、滑鼠鎖定、鍵盤，合成一個 `move`；分得出點一下和滑動，點在搖桿區也算 | [nipplejs](https://github.com/yoannmoinet/nipplejs) 加一層 |
| `buttons` | 長按不會變成選字、按住／拖曳／放開、按鈕位置大小透明度；動作按鈕放在右手拇指的位置，避開瀏海、字幕和儀表 | 自己寫 |
| `loading` | 載入畫面：照真的進度走，載不到就出現重新整理 | 自己寫 |
| `config` | 讀線上設定檔，只收列出來的數字，超出範圍夾回 | 自己寫 |
| `light` | 戶外打光：時辰（日月星、天空、霧、曝光）、電影色調、分層薄霧、跟著鏡頭的清楚影子、亮度倍率 | 自己寫，給 three.js |
| `outdoor` | 戶外光照（WebGPU 版的 `light`）：陰影裡有天光和地面反上來的暖光、逆光發亮的霧、遠山一層一層退後、低處的薄霧、月光和星星、陰天、電影色調；可再加接觸陰影、反彈光、光束、光暈 | 自己寫，給 three.js r188 以上的 `WebGPURenderer`；接觸陰影、光暈用 three 的 GTAO、Bloom |
| `models` | 從 R2 抓 meshmoor 的模型：版本由 meshmoor 決定，換模型不用改遊戲；抓不到就留著原本的方塊 | three.js 的 GLTFLoader 加一層 |
| `batch` | 幾百面牆、幾百張椅子一次畫完；每一個可以有自己的亮度，之後還能單獨晃動或藏起來 | three.js 的 InstancedMesh 加一層 |
| `crowd` | 很多個會走會跑的人：每人自己的骨架和節奏，換裝或變殭屍不跳動，遠的自動換簡單模型、少算動作 | three.js 的 AnimationMixer 加一層 |
| `horde` | 幾百到上千個會動的人一起畫：動作先算好存成一張圖，每人不用自己的骨架；近看的那幾個用 `crowd` | 自己寫，給 three.js |
| `particles` | 煙塵、濃煙、水花、火星，幾百顆一次畫完 | 自己寫，給 three.js |
| `rain` | 跟著鏡頭的雨，一次畫完，不吃主程式時間 | 自己寫，給 three.js |
| `water` | 河、池塘、海：波紋、倒映天色、岸邊變淺、石頭和船旁的水沫 | 自己寫，給 three.js |
| `underwaterview` | 水下畫面：水色和霧（紅光先消失、越深越遠越藍）、套在遊戲材質上的水底光紋、從水下看的水面（圓窗和晃動）；鏡頭穿過水面平順切換，水上不多畫任何東西；手機有低檔 | TSL，給 three.js r180 以上的 `WebGPURenderer`；水色、霧、圓窗改寫自 Abyssal Garden（MIT），光紋自己寫 |
| `water`（`flowWaterNodes`） | 流動水面：每處各自的流向和坡度，波紋、亮暗條紋、白水、貼岸泡沫，遠海接得上；只畫表面，回傳顏色、粗糙度、法線給遊戲的材質。顏色和流速都能調。水在哪、多高、往哪流由遊戲決定 | 從鐵皮末日搬來，TSL，給 three.js r180 以上的 `WebGPURenderer`；靜水和顏色源自 Streets GL（MIT） |
| `grass` | 鏡頭周圍的草：同一個地方永遠長同一叢，遠處慢慢變少，會隨風擺；可換成 meshmoor 的草；`WebGPURenderer` 也能用，人走過會撥開 | 自己寫，給 three.js |
| `shoal` | 魚群和魟魚自己游：繞圈、擺尾、拍翅、轉彎傾斜，避開玩家再聚回來；一種一次畫完，每格不逐隻算 | 游法改寫自 Abyssal Garden（MIT），避開是自己寫；給 three.js r180 以上的 `WebGPURenderer` |
| `forest` | 整片山林：給範圍、地面高度、種子，長出疏密不一的樹和林下；近的有枝有葉，遠的是照片，換的時候不跳；葉子透光、隨風動；再遠直接在地面畫樹冠 | 自己寫，給 three.js r180 以上（WebGPU，不支援就自動退 WebGL 2） |
| `ground` | 地面：幾張貼圖照雜訊混，接縫處高的先露出來；水泥地的格線、污漬、縫裡的草；`groundSoil` 給 `block` 和 `usageAt` 時鋪面整塊鋪或整塊不鋪、外圈缺塊缺角、泥土蓋到磚邊；一張貼圖鋪兩次看不出重複；`layerGround` 疊任意幾層並帶法線，還能蓋到路緣上。純 GLSL，另有 three.js 的接法；`groundNodes` 是同一套算式的 TSL 版（`WebGPURenderer`），多一個畫線 | 自己寫，任何 WebGL 2 都能用 |
| `grime` | 髒污：牆腳濺的泥、雨水往下流的痕、污漬、鋪面上的大塊濕斑和小斑；顏色、大小、泥的高度、每一種的強度都是參數，也能給 uniform 邊玩邊調；回傳一個乘在顏色上的值，哪面牆髒由遊戲用 `strength` 決定 | 從鐵皮末日搬來，TSL，給 three.js r180 以上的 `WebGPURenderer` |
| `bodylight` | 人身上的光：皮膚、布、頭髮在同一個材質裡各照各的方式受光，不多一次繪製；數字都能調，`strength` 0 等於原樣 | 自己寫，給 three.js（`WebGPURenderer`）；內建的 `MeshSSSNodeMaterial`、`sheen` 要換材質，也不能一個材質分三種 |
| `lens` | 胸前小鏡頭看到的畫面：魚眼、色差、暗角、顆粒、銳化、動態模糊，每個強度都能調，也能給 uniform 邊玩邊調，全關等於原畫面；`createShake` 算走路、轉身、急停、開槍的晃動，`stepExposure` 算進出室內要適應一下的亮度；誰看得到、畫面上的字、著色器壞掉怎麼辦由遊戲決定 | 從鐵皮末日搬來，TSL，給 three.js r180 以上的 `WebGPURenderer`；晃動和曝光只有數字 |
| `sound` | 聲音：點一下解鎖、遠近左右、遠的比較慢到也比較悶、同時太多會擋、音量（總的和分組）和靜音、整體悶住（`muffle`，接在 `direct` 的聲音不悶）；放檔案或現場合成 | 自己寫，用瀏覽器的 WebAudio |
| `underwater` | 水下聲音：悶響、水面聲（越淺越大）、划水（跟著游速）、氣泡；鐘聲、長音、鯨魚各自可開，預設關。走 `sound` 的總音量、點擊啟動和暫停；在水上什麼都不跑 | 移植改寫自 [abyssal-garden](https://github.com/Noniv/abyssal-garden) 的 `audio.js`（MIT） |
| `indoor` | 室內燈光開場先算好、乘進零件，不用即時燈；給金屬和大理石一個能反光的房間 | 自己寫 |
| `pause` | 暫停原因、切到背景、聲音跟著停和恢復、時間不暴衝 | 自己寫 |
| `quality` | 太卡自動換輕一點的畫面，順了再換回來 | 自己寫 |
| `budget` | 做不完的工作分幾格做：每格限定幾毫秒，近的先做，不要的可以抽掉 | 自己寫 |
| `stats` + `server/stats.js` | 匿名統計：造訪、幾個人（瀏覽器裡的亂數裝置代號）、有玩、玩完、停留、回訪、來源、在哪一步離開（`steps`） | 自己寫 |
| `room` + `server/room.js` | 連線房間：四碼房號、滿房、斷線自己接回原位、換房主、踢人、對時、限速 | 自己寫，跑在 Cloudflare Durable Objects |
| `server/gate.js` | 連線房間的總管：一天能用多少請求、同時幾間房，到了就不開房；加總匿名的每日用量 | 自己寫，跑在 Cloudflare Durable Objects |
| `follow` | 別的玩家在哪：兩邊各自照直線往前猜，猜錯才送一則，遠的 5 秒一則；畫面滑過去不跳 | 自己寫，只有數字 |
| `board` + `server/board.js` | 排行榜：每人留最好的一次，擋亂填、重送、快得不合理的時間；存檔續玩可帶著局號再交（`again`、`keep`、`resume`） | 自己寫，跑在 Cloudflare D1 |
| `report` + `server/report.js` | 回報問題：玩家按了才送、給短編號；只存遊戲白名單留下的欄位，不存 IP、60 天後刪，每人和全站都有上限 | 自己寫，跑在 Cloudflare D1 |
| `online` + `guard`（`server/guard.js`） | 省額度：後端每人每分鐘和每天總量的上限，滿了回「幾點再開」；遊戲收到就退成單機，到時間才再問；連不上時越等越久（說明在 [docs/quota.md](docs/quota.md)） | 自己寫，跑在 Cloudflare D1；付費的限速產品和 Rate Limiting binding 都沒有「每天總量」 |
| `save` | 存檔：設定、最佳成績、進度、裝置編號；瀏覽器擋住或滿了也不會壞 | 自己寫 |
| `startlog` | 記下開場走到哪一步：手機把頁面強制關掉也查得到，連續失敗就先用輕量畫面 | 自己寫 |
| `device` | 開場前分出弱手機、中手機、電腦；只回分級和讀到的數字，每級用什麼由遊戲決定 | 自己寫 |
| `random` | 有種子的亂數：同一個種子，地圖和人群每台都一樣；抽籤、加權、洗牌 | 自己寫，mulberry32 算法 |
| `people` | 用編號生出不重複的台灣人：網格、骨架都是純陣列，資料在 meshmoor；可指定性別、年齡層，`outfit: "jacket"` 穿外套長袖，`sleeves: true` 只把短袖換長袖；`faceOf(編號)` 加 `reface(mesh, face, {neck, top, head, skin, hair})` 給任何做好的頭換一張臉（連續變形，接縫不會裂） | 自己寫，沒有現成套件做這個 |
| `motion` | 有骨頭的人怎麼動：站、走、跑照真的速度混合，腳踩住不滑、踩得到斜坡，肩膀和手比屁股晚一點，每人走法站姿不同；只吐數字，任何畫圖引擎都能用 | 自己寫；動作檔在 meshmoor |
| `actors` | 建在 `motion` 上：每格點名誰在場，離開再回來不滑步，太久沒點名就忘掉，倒地躺著再沉下去，舉手定住，告訴腳坡度 | 從鐵皮末日搬來 |
| `stills` | 只會畫靜止網格時用：讀動作檔取定格、在 CPU 上套骨頭、活人步改喪屍步 | 從鐵皮末日搬來 |
| `sit` | 人坐在座墊上、手握把手、手指握起來、腳踩踏板；座位尺寸由遊戲給 | 從鐵皮末日搬來 |
| `wear` | 貼在有骨架的人手腳上的東西（繃帶、傷口、臂章）：從骨頭往外找皮膚鋪一張小網格，每種身材、每個精細度都合身，骨頭權重跟皮膚一樣，用同一支著色器畫；只吐數字 | 自己寫；three.js 的 `DecalGeometry` 不帶骨頭權重，人一動就掉下來 |
| `drive` | 上車、駕駛、下車：找最近的車、撞到東西就停、下車找空位、第一人稱和後方鏡頭、鍵盤和拇指同一套；給 `spec.feel` 就有慣性、側滑、壓車、坡度、撞擊反彈，給 `spec.camera` 鏡頭會跟著甩和震；只算數字，任何畫圖引擎都能用 | 自己寫（完整物理引擎對手機太重，手感也難調） |
| `engine` | 引擎聲的數字：油門、車速算出轉速、換檔、怠速和行駛循環的音量與速度；有檔車和速克達兩種；不放聲音、不碰物理 | 自己寫（現成的多半要自己的錄音切法和音訊框架） |
| `radio` | 電台節目表：`createRadio(歌單, 種子, {random: createRandom})`，`at(秒)` 回現在哪首、播到第幾秒，`skip` 跳掉抓不到的；每輪每首一次；`radioGain`、`readRadioChoice`、`nextRadioStop` 管音量和記住的選擇；歌自己用 `<audio>` 串流 | 自己寫，只有幾十行；現成的是播放器，不是一直走的節目表 |
| `sight` | 鏡頭看得到角色：`getSightShare` 算樹叢、草、樹幹該變淡多少，`stepSight` 淡入淡出；`findSightLift` 給一個「這點是不是實心」的函式，回鏡頭要抬高、拉近、多往下看多少；只算數字，不綁畫圖引擎 | 自己寫，只有幾十行；現成的鏡頭控制套件綁 three.js 或整套引擎，`drive` 的 `getChaseCamera` 只會沿直線拉近 |
| `swim` | 浮潛的身體：走下水眼睛跟著降、踩不到底就漂著、低頭臉入水、按住潛下去、沒氣自己浮上來、走上岸；不穿海底；只算數字 | 自己寫，只有幾十行；現成的角色控制器綁物理引擎或整套引擎 |
| `ragdoll` | 人被撞飛、摔車、倒地：從當下的姿勢鬆掉，照力道飛出、翻滾、貼著地面停下，再爬起來或躺著；膝蓋手肘不反折、不穿地；地面和牆由遊戲用函式給；只算數字，任何畫圖引擎都能用 | 自己寫（Rapier、cannon-es 要多載一整套引擎，關節限制和「絕不穿地」還是得自己補） |
| `loop` | 主迴圈：遊戲每步時間固定，每格畫一次；切背景不會暴衝 | 自己寫 |
| `pace` | 每秒跑幾格由遊戲說了算：手機鎖 30、選單和暫停更少，節拍穩；面板底下少畫；鎖住時 `quality` 還是判斷得出手機快慢 | 自己寫 |
| `caption` | 字幕、提示、警告：照字數停留、排隊、只說一次、暫停就停 | 自己寫 |
| `titlesign` | 招牌字：傳文字、顏色、大小，畫成 SVG（厚邊加兩道斜線），2～6 字自動排一或兩行；字的外框由遊戲打包時做好傳進來，沒傳就用網頁字型 | 自己寫 |
| `dash` | 角落的儀表板：上緣或下緣、一行可以當按鈕並標按鍵、位置、避開瀏海、手機橫拿自動排成一列、值沒變就不動畫面；有哪幾行、長什麼樣由遊戲決定 | 自己寫 |
| `share` | 分享和複製：手機開分享選單，電腦複製，舊瀏覽器也行 | 自己寫 |
| `stream` | 先進場、再變漂亮：開場只等小圖，大圖和模型照重要順序在背景換上，抓不到就留著小的 | 自己寫，給 three.js |
| `warmup` | 開場先把貼圖和材質準備好，中途出現新東西不會頓 | 自己寫，給 three.js（`WebGPURenderer` 用它的 `compileAsync`） |
| `sendless` | 沒變的資料不重送顯示卡 | 自己寫，給 three.js 的 `WebGPURenderer`（改它內部的函式，對不上就不動） |
| `keepshaders` | 編過的著色器留著；沒編好的晚幾格出現，不卡住整個畫面 | 自己寫，同上 |
| `pictures` | 圖片在旁邊的執行緒開、縮、讀像素；做不到就在頁面做或回 `null` | 自己寫 |
| `timing` | 效能紀錄：最慢的幾格在做什麼，玩家一鍵複製 | 自己寫 |

## 放進遊戲：兩種方式

**一、複製固定版本（預設，最穩）。** 在這裡執行，檔案會複製到遊戲裡，並寫下是哪一版：

```sh
node scripts/vendor.mjs ../my-game/partmoor input buttons loading
```

```html
<script src="partmoor/input.js"></script>
```

之後用全域的 `Partmoor.createInput(...)`。換新版就再跑一次，然後部署遊戲。

**二、線上載入。** 把 `loader.js` 複製到遊戲裡。遊戲開啟時先讀這裡的 `versions.json`，再從 CDN 載入那個版本，換版本不用重新部署。適合不在開場第一刻就要用的零件。

```js
const P = await loadPartmoor('my-game', { parts: ['quality', 'stats'], pin: '<40 碼 commit>', local: './partmoor/' });
```

遊戲同時把別的零件打包在裡面時，加 `keep: true`：換版本時只丟掉這次要載的零件，其他的留著。

```sh
node scripts/release.mjs my-game            # 只有這款換到目前的 commit（要先推上 main）
node scripts/release.mjs default            # 沒有自己一行的遊戲全部換
node scripts/release.mjs my-game <commit>   # 換回舊版
node scripts/release.mjs my-game follow     # 改回跟著 default
git commit -am "Release" && git push
```

玩家大約 5 分鐘內拿到，已經開著的頁面要重新整理。

會打包的專案也可以直接 `import` `src/index.js`。實作依用途放在 `src/` 的資料夾（[目錄](PARTS.md#src-目錄)），所有參數都寫在各檔案開頭（拆過的零件在同名資料夾裡）；舊路徑 `src/<零件>.js` 照樣能用。範例：`demo/index.html`（操作）、`demo/phone.html`（直拿橫拿、點一下、動作按鈕）、`demo/light.html`（打光，可以拉時間）、`demo/world.html`（小兵、草、水、雨、煙塵、聲音）、`demo/ragdoll.html`（撞飛、翻滾、爬起來）、`demo/forest.html`（山林，要能連網抓植物）、`demo/drive.html`（汽車和機車的手感，可以切回原本的比）、`demo/shoal.html`（魚群和魟魚，點畫面放玩家進去）。

## 操作、按鈕、載入

```js
const load = Partmoor.createLoading({ title: '我的遊戲', first: 'code', steps: {
  code: { at: .1, next: .5, sec: 5, msg: '載入中…' }, build: { at: .5, next: .95, sec: 8, msg: '佈置場景…' } } });
load.step('build');   // 真的開始那一步時呼叫
load.done();          // 第一個畫面畫出來後

const input = Partmoor.createInput(canvas, { onLook(dx, dy) { yaw -= dx; pitch -= dy; }, onUnlock() { pause.add('menu'); } });
const { x, y, amount } = input.move;   // 每格讀：x 右、y 前、amount 0 到 1

Partmoor.guardTouch([fireButton]);     // 按住不會跳出「全選」
Partmoor.press(fireButton, { down() {}, move(dx, dy) {}, up({ tap, cancelled }) { if (!cancelled) shoot(); } });
```

## 電腦、手機直拿、手機橫拿

```js
const screen = Partmoor.createScreen({ onChange(now, before) { layout(); } });   // 大小、拿法、手指或滑鼠變了才叫；now.kind 是 'computer'、'upright'、'sideways'
camera.aspect = screen.aspect; camera.fov = screen.fov({ across: 75, min: 60, max: 80 }); camera.updateProjectionMatrix();

const input = Partmoor.createInput(canvas, { onLook, onTap(x, y) { grabAt(x, y); } });   // 只算手指短短點一下；滑動、按鈕、滑鼠都不算

const action = Partmoor.placeAction(actButton, { side: screen.touch ? 'right' : 'center', avoid: [caption, gauge] });   // 會擋到字幕或儀表就自己往上移
action.side = 'center';   // 之後可以換邊
```

- 視角範圍、抓取距離、閉氣秒數這類手感數值由遊戲決定，不放在這裡。`screen.fov` 的數字只是預設值。
- 頁面的 viewport 要有 `viewport-fit=cover`，避開瀏海才有作用。
- `placeAction` 只管位置，按鈕的大小和樣子寫在遊戲的 CSS；要藏起來就用 `hidden`。

## 用真的手指測試

`tools/fingers.mjs` 用 Chrome 送真的觸控，直拿、橫拿各跑一遍，每款遊戲都能用。複製到遊戲：`node scripts/vendor.mjs ../my-game/partmoor screen input buttons fingers`。它只給測試用，網頁不要載入。

```js
import { fingers } from '../partmoor/fingers.mjs';   // 需要 playwright，或設環境變數 PLAYWRIGHT 指到它的資料夾
await fingers({ root: '.', out: process.argv[2], query: '?test', ready: '.go', async play(f) {
  await f.tapOn('.go'); await f.swipe(f.W * .8, f.H * .5, -120);         // 點、滑；f.down / f.move / f.up 可以同時用好幾隻手指
  f.check(await f.get(() => game.started), '開始了');
  await f.clear('#act', ['#caption', '#gauge']);                         // 按鈕在畫面內、在右邊、夠大、沒蓋到東西
  await f.turn(); await f.shot('turned');                                // 玩到一半轉向，拍一張
} });
```

## 存檔、亂數、主迴圈、字幕、分享

```js
const save = Partmoor.createSave('my-game');            // 鍵名是 my-game-xxx；舊程式直接寫進去的純文字、'1'、'0' 也讀得懂
save.set('best', 42); save.get('best', 0);              // 第二個值是預設，存的東西種類不對也會回預設
save.update('times', t => [...t, 42].sort((a, b) => a - b).slice(0, 5), []);

const random = Partmoor.createRandom('chapter-1');      // 同一個種子每次都一樣；整數種子跟常見的 mulberry32 數字相同，換過來地圖不會變
random.int(1, 6); random.pick(list); random.pick(list, x => x.weight); const trees = random.fork('trees');

const loop = Partmoor.createLoop({ paused: () => pause.paused, update(dt) { step(dt); }, draw(dt, part) { render(); } }); loop.start();

const caption = Partmoor.createCaption({ paused: () => pause.paused });
caption.say('跟著我的水痕走。', { who: '前車', key: 'go' });    // 停多久照字數算；同一個 key 只說一次；wait: true 會排隊
Partmoor.placeAction(actButton, { avoid: [caption.element] });

shareButton.onclick = async () => { const r = await Partmoor.shareIt({ title, text, url }); if (r === 'copied') caption.say('已複製'); };   // 要直接寫在點擊裡，前面不能先等別的
```

## 固定幀數、開場紀錄

```js
const log = Partmoor.createStartLog('my-game', { mayBeSafe: screen.touch });   // 載大東西之前；log.last 是上次，open: true 就是突然斷掉
if (log.safe) useLightPicture();                         // 連續兩次沒撐住；玩家要改回來：log.forget() 再重新整理
log.reach('進城', 'WebGPU'); log.play(dt);               // 走到哪、每格玩了多久；玩滿兩分鐘就算成功
log.fail(error);                                         // 頁面自己知道壞了（顯示卡斷線）

const pace = Partmoor.createPace();
function frame(ms) {
  requestAnimationFrame(frame);
  if (!pace.take(ms, isPhone ? Partmoor.pickRate([[paused, 10], [loading, null]], 30) : null)) return;   // 沒輪到就整格跳過
  for (let n = pace.ticks({ code, card }); n > 0; n--) quality.tick(ms);   // 不能直接叫 quality.tick：鎖 30 看起來就像手機很慢
  step(); if (pace.wantsPicture()) draw();
}
pace.cover(panel, 'part'); pace.cover(panel, null);      // 面板開、關；'all' 是整個蓋住，完全不畫
```

紀錄只留在這台裝置，不會送出去。範例：`demo/starts.html`。

## 儀表板

```js
const dash = Partmoor.createDash({ items: [
  { key: 'kills', label: '殺敵', value: () => me.kills },                          // 給函式：update 時自己來問
  { key: 'damage', label: '傷害', value: 0 },                                      // 給數字：之後用 set 改
  { key: 'hp', label: '體力', value: () => me.hp, max: 100, warn: v => v < 30 },   // 有 max 就多一條長條
  { key: 'stars', value: 3, draw(box, v) { box.textContent = '★'.repeat(v); } } ] });   // 這一行完全自己畫
dash.update(ms);                       // 每格叫，裡面自己限速
dash.set({ damage: 340 }); dash.show('hp', false); dash.hidden = true;
dash.place({ x: 64 });                 // 左上角已經有選單鈕，往右讓
```

顏色用 CSS 變數 `--pm-dash-back`、`--pm-dash-text`、`--pm-dash-bar`、`--pm-dash-warn`；要大改就給 `className` 自己寫。範例：`demo/dash.html`。

## 開場熱身、效能紀錄

```js
const warmup = Partmoor.createWarmup(THREE, { renderer, scene, camera });
await warmup.run({ onProgress: k => {} }); load.done();   // 東西都放進場景後、載入畫面收掉前；藏著的、很遠的也會準備好

const timing = Partmoor.createTiming({ title: '我的遊戲', renderer, label: () => level });
timing.frame(ms); timing.part('模擬', () => step(dt));     // 每格第一行叫 frame；暫停時叫 timing.frame(null)
copyButton.onclick = () => Partmoor.copyText(timing.text());   // 玩家貼給你，看得出是程式慢、還是中途才做材質
```

走路中途才到的東西（新的一塊地圖、剛下載的模型），放進場景前先準備好：

```js
await warmup.prepare(tile); scene.add(tile);              // 一次一個，照順序；warmup.busy 看還有沒有
```

用 `WebGPURenderer`（r188 以上）時，著色器在旁邊編，不擋遊戲，可以邊玩邊熱身；這時給 `shadows: false`，不然影子會閃一下。畫面先畫進一張圖再加效果的（`outdoor` 的 `finish`），給 `target: () => 那張圖`，不然編好的對不上。

中途改了畫質、影子或燈的數量，材質要重做：`warmup.reset()` 再 `run()` 一次。操作範例：`demo/basics.html`。

## 一格做不完的工作

```js
const budget = Partmoor.createBudget({ ms: 4 });                 // 每格最多 4 毫秒，至少做一步
budget.add(function* () { buildWalls(tile); yield; buildRoofs(tile); }, { order: distance, key: tile.id });   // 每個 yield 是可以停的地方
budget.run();                                                    // 每格叫一次；載入畫面還在時 budget.run(Infinity)
budget.drop(tile.id);                                            // 走遠了，不用做了
```

## 上車、駕駛、下車

`drive` 只算數字：畫車、按鈕和聲音由遊戲做。每台車的大小、速度、座位、鏡頭距離（`spec`）由遊戲給，欄位寫在 `src/people/drive.js` 開頭。長度是公尺，`scale` 是遊戲世界幾個單位算一公尺。

```js
const car = findVehicle(cars, x, z, reach, scale);            // cars：[{pose: {x, z, heading}, spec}]
const state = createDriveState(car.pose);
const stick = input.move;                                     // input 零件的拇指搖桿
const hit = stepDrive(state, getDriveInput(keys, stick.x, stick.y), car.spec, seconds, scale, depth);
const eye = getDriverEye(state, car.spec, ground, scale);     // 後方鏡頭用 getChaseCamera
const out = getExitSpot(state, car.spec, radius, scale, isFree);   // null：卡住了，不能下車
```

鍵盤用 `KeyboardEvent.code`：W S A D 或方向鍵開，`Space` 手煞車。上下車和切換視角的鍵、按鈕由遊戲決定。

### 手感：慣性、側滑、壓車、撞擊

不給 `spec.feel` 和 `spec.camera`，每個數字都跟以前一模一樣（測試逐位元比）。給了才有，裡面每一項不寫就是關。完整欄位在 `src/people/drive.js` 開頭。

```js
const feel = { response: 25, slip: .3, handbrakeGrip: .35, handbrakeBrake: .4, slope: 1, dive: .05, roll: .07, bounce: .35, jolt: .1 };
const car = { ...spec, feel, camera: { wide: 14, lag: .22, shake: .3 } };
const bike = { ...spec, feel: { ...feel, roll: undefined, bank: .65 }, camera: car.camera };   // 兩輪往內壓車，角度在 state.lean
const camera = createDriveCamera(state);                      // 上車時一次
const hit = stepDrive(state, input, car, seconds, scale, depth, { ground });   // ground(x, z)：地面高度，世界單位，算坡度用
stepDriveCamera(camera, state, car, seconds);
body.rotation.set(state.pitch, 0, state.roll + state.lean);   // 車身：點頭、側傾；車頭朝 +z、左邊是 +x
if (hit > 6) crash(state.hit);                                // {speed, x, z（車被推的方向）, left, forward（撞在車上哪裡，公尺）}
const view = getChaseCamera(state, car, y, getForwardYaw(camera.heading), pitch, scale, isBlocked);   // 再加 camera.x、camera.y、camera.roll，視角加 camera.wide 度
```

- `depth` 要說得出「多深」，反彈方向才準；只會回答有沒有撞到的，就照原路彈回去。
- 撞多大力算摔車、扣多少體力由遊戲決定，這裡只回報力道和方向。

## 被撞飛、跌倒、爬起來

`ragdoll` 接 `motion` 的人，寫回同一份 `man.bones`，原本怎麼畫就怎麼畫。推力和速度是公尺／秒；位置和 `depth` 用遊戲世界的單位，`man.scale` 是一公尺幾個單位。完整欄位在 `src/ragdoll.js` 開頭。

```js
const dolls = Partmoor.createRagdolls({ ground: (x, z, y) => height, depth: (x, z, radius, y) => deep, friction: .8 });   // depth 跟 drive 同一個函式；地上濕滑 .4、草叢 1.2
const doll = dolls.fall(man, { push: { x, y, z }, height: .5, spin: 0 });     // 力道多大、撞在離腳幾公尺：撞腿頭往後甩，撞胸口往前撲
motion.update(men, dt, eye); dolls.update(dt);                                // 每格，順序不能反
if (doll.knock > 3) thud(doll.knock);                                         // 這一格身體撞到地或牆多重
if (doll.state === 'lying' && doll.time > 1) doll.rise();                     // falling → lying → rising → up；不叫 rise 就一直躺著
if (doll.state === 'up') dolls.release(man);                                  // 站好了，還給遊戲
```

- 倒地期間不要改 `man.x`、`y`、`z`；鏡頭跟 `doll.x`、`y`、`z`（屁股的位置）。`rise()` 之後 `man` 已經在要站起來的地方，等 `up` 再讓他走。
- 不用 `motion` 的：`dolls.stand(bones, { x, y, z, turn, scale })` 做一個站著的人，`bones` 是 `people.make()` 給的那份。
- 躺著、倒下、爬起來的途中都能再撞一次：再叫 `fall` 或 `doll.push`。
- 撞多大力才跌、扣多少體力由遊戲決定。人跟人不會互相擋。身體是用球去碰地的，衣服可能陷進地面幾公分；很薄的牆角、樓梯邊也可能露出一點。
- 四個人同時翻滾，一格約 0.2 毫秒（在 Node 量的）；躺好之後不花時間，也不再問地面高度。

## 線上設定檔

```js
const n = await Partmoor.loadConfig({ files: ['config.json', 'https://raw.githubusercontent.com/me/repo/main/my-game.json'],
  section: isPhone ? 'mobile' : 'desktop', limits: { fog: [0, 2], buttonRight: [0, 120] } });   // 後面的檔案蓋過前面的
Partmoor.placeButtons({ right: n.buttonRight });
```

## 打光

```js
Partmoor.filmColor(THREE, renderer); Partmoor.layeredHaze(THREE); Partmoor.softShadowEdge(THREE);   // 開場叫一次，要在第一個材質之前
const day = Partmoor.createDaylight(THREE, { renderer, scene, sun, hemi });
const shadow = Partmoor.followShadow(THREE, { sun, camera, radius: 110 });
skyDome.material = day.sky;            // 套在鏡頭外的大球上

// 每格
const el = Partmoor.sunDirection(hour, dir, { latitude: 25, declination: -16 });
day.apply(el, dir); shadow(); Partmoor.scaleLight({ renderer, sun, hemi }, { exposure: 1.1 });
```

各時辰的顏色在 `DAY_KEYS`，遊戲可以用 `keys` 換成自己的一套。在 three.js r128 上測過。

## 模型、批次、室內燈光

```js
const store = Partmoor.createModelStore(THREE, { game: 'my-game', folder: 'styles/modern-realistic/' });
const lamps = Partmoor.createLampLight({ ambient: level => [.4, .34, .25] });
lamps.add({ x: 3, z: 5, room: 'bar', color: [1.1, .8, .45] });
scene.environment = Partmoor.roomReflection(THREE, renderer);

const batch = Partmoor.createBatch(THREE, { light: i => lamps.at(i.x, i.z, 0, i.room) });
const id = batch.add('round_table', { parent: floor1, x: 4, z: 5, room: 'bar' });
batch.build('round_table', [{ geometry: box, material: plain }]);        // 先用方塊頂著，馬上能玩

await store.open();                                                      // 抓不到會 reject：不用處理，方塊還在
await Partmoor.runJobs(batch.names().map(n => async () => batch.build(n, store.parts(await store.load(n)))));
batch.set(id, { tilt: .03 });                                            // 晃一下；{ hidden: true } 藏起來
```

會動的人：

```js
const crowd = Partmoor.createCrowd(THREE, { clips: (await store.load('people_clips')).animations, distances: [7, 18] });
const day = crowd.look([await store.load('guest_1'), await store.load('guest_1_mid'), await store.load('guest_1_far')]), a = crowd.actor(day);
scene.add(a.object); a.play('Walk', { speed: 1.1 });     // 每一幀：a.tint(...lamps.at(x, z)); a.update(dt, distance)
a.play('Turn', { at: 1.2 });                              // 倒地、爬起來這種由遊戲計時的動作，直接指定秒數
```

街上幾十個身材都不同的人，走路不滑步（`motion`，不用 three.js；60 人、8 個細算，一格約 0.2 毫秒，在 Node 量的）：

```js
const people = Partmoor.createPeople({ male, female }), motion = Partmoor.createMotion({
  motions: { ...Partmoor.readMotions(clips), ...Partmoor.readMotions(moves) },            // people_clips.glb、people_moves.glb 的 ArrayBuffer；同名的後面蓋前面
  styles: { living: { still: ['Stand', 'StandBack', 'StandHips'], moves: ['Walk', 'Jog', 'Run'] }, undead: { still: ['ZIdle'], moves: ['ZWalk'] } }, near: 8 });
const who = people.make(7), body = motion.body(who.bones), man = motion.person(body, { style: 'living', seed: 7 });   // body 同一種身材共用一份
man.x = x; man.y = ground; man.z = z; man.turn = Math.atan2(dx, dz); man.scale = who.tall;                             // 每一格由遊戲給；站、走、跑自己看速度決定
man.look = { x, y, z }; man.carry.R = 1; man.play('ZBite', { legs: false }); man.play('Turn', { from: .05, to: .3, hold: true });
motion.update(all, dt, camera.position);  motion.near = 4;                                                              // 太卡就調小：只有最近幾個人細算
bag.position.copy(man.hand('R'));                                                                                       // 手在哪裡
```

在手上貼一個傷口或繞一圈繃帶（`wear`）。拿到的網格跟 `people` 的同一種形狀，換一張貼圖、同一組骨頭畫就好：

```js
const bite = Partmoor.wearOn(who, { from: 'Forearm.L', to: 'Grip.L', at: .5, long: .1, around: .1, facing: [-.7, 0, .7], picture: [0, 0, .5, .5] });    // wounds.webp 左上格；材質要半透明、不寫深度
const wrap = Partmoor.wearOn(who, { from: 'Forearm.R', to: 'Grip.R', long: .12, around: Infinity, facing: [.7, 0, .7], lift: .005, picture: [.5, .5, 1, 1] });   // 繞一整圈，不透明
```

人面向 +z，所以骨頭名字的 `.L` 在 -x，是**這個人自己的右手**；字幕要寫左手右手時別寫反。

`man.bones` 是每根骨頭 3 列、每列 4 個數，已含轉向和身高。每人一列放進浮點貼圖（寬 = 骨頭數 × 3），著色器裡取頂點的四根骨頭：點 = Σ 權重 × (三列 · (x, y, z, 1))，再加上人的位置；WebGPU、WebGL2 都一樣。

遊戲要自己載入 three.js 和 `GLTFLoader`。在 meshmoor 的 `games/<遊戲>/version.json` 決定用哪一版。在 three.js r128 上測過。

## 聲音

```js
const sound = Partmoor.createSound(), pause = Partmoor.createPause({ audio: () => sound.context });
startButton.onclick = () => { sound.start(); wind = sound.hum({ frequency: 320, volume: .05 }); };   // 手機一定要在點擊當下叫 start
sound.load({ drum: { files: ['base/sfx/war_drum.mp3'], volume: .9 } }, f => store.url(f));            // store 是上面的模型庫，要先 open()
sound.setEar(camera);                                                  // 每一格
sound.play('drum', { at: { x: 40, y: 2, z: -10 }, pitch: .05 });       // 沒給 at 就是在耳邊
sound.noise({ at, from: 1800, to: 60, seconds: 1.4, volume: 1 });      // 不用檔案：爆炸、腳步、水聲
sound.tone({ from: 90, to: 26, seconds: .8 });                         // 鼓、嗶聲
```

### 水下的聲音

```js
const water = Partmoor.createUnderwater({ sound, surfaceReach: 6, fullSpeed: 2 });   // 兩個數字是手感，照遊戲調
water.update({ under: headUnder, depth, speed });   // 每一格：頭在不在水下、水面下幾公尺、游速（公尺/秒）
sound.muffle(headUnder ? .7 : 0);                    // 遊戲別的聲音要不要跟著悶，由遊戲決定；水下聲音不受影響
water.set({ whales: true });                         // bells、drone、whales、volume（0～1）
water.destroy();
```

不另開 AudioContext：`sound.start()` 之前叫 `update` 沒事，之後自己接上；`createPause({ audio: () => sound.context })` 一起暫停。其他參數和預設值在 `src/av/underwater.js` 最上面（`UNDERWATER_DEFAULTS`）。展示頁 `demo/underwater.html`。離線算出的峰值（`sound` 音量 1）：預設 -7.4 dBFS、三個全開 -4.9 dBFS（`test/underwater.mjs`）。真機試聽：未實測。

## 一大群人

```js
const horde = Partmoor.createHorde(THREE, { levels: [near, mid, far], clips, once: ['DeathFront'], max: 1000, distances: [16, 60],
  show: name => !name.startsWith('w_') || name === 'w_spear', tinted: name => name === 'Cloth' });   // 只拿長矛；只有衣服染成軍隊顏色
scene.add(horde.object);
const m = horde.add({ x, y, z, turn, clip: 'Walk', tint: [1, .5, .4] });   // 之後直接改 m.x、m.z、m.turn
horde.play(m, 'DeathFront'); horde.update(dt, camera);                     // 每一格 update 一次
```

`max` 要給到最多會有的人數；超過時，先加入的人優先畫。

## 煙塵、雨、水、草

```js
const air = Partmoor.createParticles(THREE, { wind: [1, 0] }); scene.add(air.object);
air.burst('dust', { x, y, z, count: 30, radius: 1 }); air.update(dt, camera);         // dust smoke spray sparks，或自己給一組數字
const rain = Partmoor.createRain(THREE); rain.update(dt, camera, { amount: .6, wind: [1.5, 0] });
const water = Partmoor.createWater(THREE, { size: [200, 40], at: [0, 0, -14], flow: [.8, 0], bank: .14, depth: (x, z) => 0 - groundHeight(x, z) });
water.ring(0, rock.x, rock.z, .5); water.colors({ sky: day.horizon }); water.update(dt);
// 可選：createWater 的 sunGlint: { direction: [0,.25,-1], color: '#fff2cf', strength: 1, gloss: 180 }
// direction 為水面朝太陽的方向；可隨日夜更新 water.uniforms.uSunDir.value.copy(toSun).normalize()。
// 流動水面（WebGPURenderer，r180 以上；和上面的 createWater 是兩條路，互不影響）。在 Fn() 裡用；picture 是可重複的波紋貼圖（紅綠 = 坡度，waveNoise 可以現做）：
const stream = Partmoor.flowWaterNodes(TSL, Partmoor.groundNodes(TSL));
const s = stream.surface({ picture, at: TSL.positionWorld.xz, time, flow, slope, shore });   // flow：vec2 流向，長度 0 靜水、0.5 以上是河；shore：離岸公尺，小於 0 丟掉
// s.color、s.roughness、s.normal（世界座標、y 朝上）接到自己的材質；離岸很遠的大片水面用 stream.openSea({ picture, at, time })。數字在 Partmoor.FLOW_WATER，第二個參數可改。
// 不給 sunGlint 時舊 shader 不變；手機可不開。使用既有波浪法線，不增加貼圖或繪製次數。
const grass = Partmoor.createGrass(THREE, { height: groundHeight, density: (x, z) => onPath(x, z) ? 0 : 1 }); grass.update(dt, camera); grass.setAmount(.4);
Partmoor.createGrass(THREE, { TSL, geometry, tall: .3, scale: (x, z) => 1, dryness: (x, z) => 0, origin: [x0, z0] });   // WebGPURenderer（r180 以上，THREE 是 three/webgpu）；很大的地圖用 origin，搬原點叫 setOrigin(x, z)；setWalker(x, y, z) 把腳邊的草撥開
Partmoor.createGrass(THREE, { TSL, ready: (x0, z0, x1, z1) => tileVersion(x0, z0), cull: true });   // 地圖一塊一塊到的：還沒到回 false，之後回一個數字，數字變了那一格重長、舊的留到新的好；cull：鏡頭後面和遠處看不到的不送顯示卡，畫面一樣、三角形約剩三到六成
Partmoor.mixGround(landMaterial, { map: concrete, height: null, size: 3, baseSize: 2 });   // 原本的 map 上再混一層；amount 可以自己寫 GLSL
Partmoor.layerGround(landMaterial, { lines: 'float big = groundNoise(at / 17.);', layers: [{ map: soil, normal: soilN, size: 3 }, { map: gravel, size: 2, amount: 'smoothstep(.5, .7, big)', tint: [1, .95, .9] }] });   // 由下往上；材質自己有 map 就留在最底（路面），土只蓋邊緣
// 不用 three.js：把 Partmoor.GROUND_GLSL 貼進自己的著色器，裡面有 groundNoise、groundBlend、groundTexture、groundTwoSizes、groundTilt、groundYard
const { groundPlace, groundTexture, groundYard, paintLine } = Partmoor.groundNodes(TSL);   // WebGPURenderer（r180 以上）；數字和 GLSL 版一樣。在 Fn() 裡用：
const place = groundPlace(positionWorld.xz.toVar()), yard = groundYard(place.at, .5, place.pixel), stone = groundTexture(map, null, place, 3);   // 陣列貼圖把 null 換成第幾層
const white = paintLine(toMiddle.abs(), .075, place.pixel);   // 離線中間幾公尺、半寬、一個像素幾公尺
// 可選：雪的比例 0..1，海拔、坡度、像素尺度、雪線與過渡寬度、兩種斑塊尺寸、露岩斜度及比例由遊戲給。
const { groundSnow } = Partmoor.groundNodes(TSL);
const snow = groundSnow(place.at, elevation, slope, place.pixel, snowLine, edgeWidth, patchSize, detailSize, steepStart, steepEnd, rockShare);
color.assign(mix(color, snowColor, snow)); // 雪色由遊戲決定；GLSL 版 groundSnow 的參數相同
// 通用山地覆蓋：在 Fn() 內，以已存在的地表明暗 mixedCoarse 和遊戲地理資料作輸入。
const profile = {
  heightRange: [1000, 2200], raggedHeight: 320, slopeRange: [.25, .7],
  distanceRange: [250, 650], usageRange: [.02, .15], patchSize: [160, 240], patchOffset: 7,
  gentleColors: [[.32, .24, .18], [.47, .39, .31]], steepColors: [[.2, .22, .24], [.38, .4, .42]],
  brightnessRange: [.6, 1.4], brightnessMix: .5,
};
const mountain = Partmoor.groundAlpine(TSL, {at: relativeXZ, height: elevation, slope, distance, usage, coarse: mixedCoarse}, profile);
color.assign(mix(color, mountain.color, mountain.amount));
forestCover.mulAssign(mountain.amount.oneMinus());
// CPU 點地材質查詢：相同 profile，at 是數字 [x,z]，其他數字輸入也照 shader。
const share = Partmoor.groundAlpineShare({at: [x, z], height: h, slope: rise, distance: away, usage: built}, profile);
const { wallGrime, groundGrime } = Partmoor.grimeNodes(TSL, Partmoor.groundNodes(TSL));   // 雜訊從 ground 來。一樣在 Fn() 裡用，乘在還是 sRGB 的顏色上：
color.mulAssign(wallGrime(vec2(alongInWindows, upInFloors), dirty.mul(glass.mul(.7).oneMinus()), { footHeight: .32, streak: .5, color: [.68, .64, .57] }));   // 不給第三個就是預設（GRIME.wall）；strength 0 是乾淨
color.mulAssign(groundGrime(place.at, .8, { size: 1.5 }));   // 公尺
```

高地的明暗塑形可另外使用 `groundRelief(TSL, {slope, sun, height, distance}, profile)`。坡度是世界 x/z 的升高／水平距離，sun 是朝向太陽的單位向量；profile 由遊戲提供 `heightRange`、`distanceRange`、`daylightRange`、`contrast`、`maxShade`、`maxLight`。若地形頂點本來就有坡度，在頂點計算並插值，將回傳值乘到最終線性漫反射顏色（建成區可再淡出）。平地、正午直射、近距離及夜間回到 1；不查新貼圖、不改幾何或覆蓋率，不是真正的遠山投影。

### 魚群和魟魚（WebGPU）

```js
const fish = Partmoor.createShoal(THREE, TSL, { model: gltf.scene, count: 120, at: [0, -2, 0], range: [8, 5], speed: 1, flee: { radius: 2.5 }, between: [-6, -.3] });
const rays = Partmoor.createManta(THREE, TSL, { model: rayScene, count: 2, at: [0, -3, -10], range: [14, 10] });
scene.add(fish.object, rays.object);
fish.update(dt, player.position); rays.update(dt);                 // 每一格一次；沒有要避開的就不給第二個
fish.set({ speed: 1.6 }); fish.setCount(60);                       // 隨時可改；手機弱就少畫
```

- **模型怎麼做**（同 glTF）：鼻子朝 +Z、背朝 +Y、翅膀沿 ±X、單位公尺、原點在身體中間；魟魚翅膀攤平、尾巴朝 -Z。朝別的方向就給 `facing`（繞 Y 的弧度）。
- 翅膀和身體要有夠多的頂點才彎得起來（展示頁的魟魚橫向 24 段）。一種魚做成一個網格就是一次繪製；幾個網格就幾次。
- `flee.radius` 內的魚會讓開，最近約剩半徑的四分之三；走遠後約 `regroup` 秒聚回來。`between` 是 y 的上下限（海底和水面）。魟魚預設不避，要避就給 `flee`。
- 座標是 `object` 自己的座標；`update` 的點給世界座標。材質、貼圖、霧沿用遊戲模型的；要影子自己在 `object` 的網格上開。所有數字在 `Partmoor.SHOAL_DEFAULTS`、`MANTA_DEFAULTS`。
- 展示：`demo/shoal.html`（臨時形狀；`?gl=1` 走 WebGL 2）。實機幀時間**未實測**。

### 人身上的光（WebGPU）

```js
// 每個點是什麼（1 皮膚、2 布、3 頭髮）放在頂點資料裡；手機想省就不要呼叫
const what = varying(attribute('what', 'float')), is = n => what.sub(n).abs().oneMinus().clamp();
Partmoor.addBodyLight(THREE, TSL, material, { skin: is(1), cloth: is(2), hair: is(3), strand, strength: 1 });   // 第一次畫之前叫；strand：頭髮的走向（視角空間），沒給就沒有光帶；其他數字在 Partmoor.BODY_LIGHT
```

### 鏡頭（WebGPU）

```js
const lens = Partmoor.createLens(THREE, TSL, { bend: .32, fringe: .014, shade: .93, grain: .09, sharpen: .3 });   // 不給就是預設（Partmoor.LENS）；手機想省就 blurSteps: 4，0 是不要動態模糊
const quad = new THREE.QuadMesh(lens.material), shake = Partmoor.createShake(); let gain = 1, was = null;          // shake 的數字在 Partmoor.SHAKE
// 每一格：
shake.update(dt, { x, z, yaw, pitch, shot }); lens.follow(shake, camera);                                        // 只有畫面晃，瞄準不受影響
lens.uniforms.gain.value = gain = Partmoor.stepExposure(gain, was, indoors, sunHeight, dt); was = indoors;
lens.uniforms.lens.value = isZombie ? 1 : 0;                                                                     // 0：沒有魚眼、色差、暗角，其他照舊
renderer.autoClear = false; quad.render(renderer);                                                               // 場景畫完才畫；它讀已經畫好的畫面，不用另外開一次繪製。包 try/catch，壞了就不畫
```

### 戶外光照（WebGPU）

```js
const light = Partmoor.createOutdoorLight(THREE, TSL, { sun });      // sun：遊戲自己的 DirectionalLight，影子也是遊戲自己的
scene.add(light.fill); scene.backgroundNode = light.skyNode; scene.fogNode = light.airNode; light.filmColor(renderer);   // 不要再放環境光、半球光
light.apply({ toSun, toMoon, ground: 地面高度, clouds: 0, mist: 1 });   // 每一幀；太陽下山後 light.toLight 會換成月亮的方向
sun.position.copy(sun.target.position).addScaledVector(light.toLight, 1000);
const finish = light.finish({ renderer, scene, camera, ao, bloom, shadows: () => [sun.shadow] });   // ao、bloom：three/addons/tsl/display/ 的 GTAONode、BloomNode；弱的手機不要，照舊 renderer.render
finish.set({ contact: true, bounce: true, beams: true, glare: true }); finish.render();             // 代替 renderer.render(scene, camera)
```

- 數字都在 `OUTDOOR_KEYS`（太陽每個高度一列，線性光），遊戲可以帶自己的表。
- 只想讓陰影亮一點或暗一點：`light.apply({ ..., fillPower: 1.3 })`，乘在所有不是太陽、月亮直射的光上，天空的樣子不變。每一幀都要給，不給就是 1。改 `light.fill.intensity` 沒有用。
- 只提高夜間地面的辨識度：`createOutdoorLight(THREE, TSL, { sun, nightFill: 1.8 })`，或在 `light.apply` 當幀指定。`nightFill` 0–3，預設 1；日落後漸入，只改既有陰影補光與地面反光，不改天空、月光、霧、曝光或繪製次數。各遊戲自己選擇倍率。
- 雪線和夜間補光的固定測試山景：`TERRAIN_COMPARE=./shots node test/terrain-compare.mjs`，輸出桌面、直向及橫向的 WebGPU／WebGL 2 對照，不需要地圖或美術素材。
- `contact` 牆腳和車底的暗、`bounce` 陰影靠近曬到太陽的地面時比較亮比較暖、`beams` 陰影之間的光束、`glare` 光暈。後兩樣只在太陽低的時候畫；`bounce`、`beams` 要影子圖，拿不到就自己關掉。串接陰影（CSM）的 `shadows` 由近到遠排。
- 手機可選 `light.finish({ ..., contact: { quality: 'mobile' } })`：GTAO 保持半解析度及原本的樣本、半徑和強度，只把接觸陰影的 16 點深度感知重建改成 4 點（不影響反彈光、光束或預設模式）。較窄的濾波有機會看見更多取樣噪聲，請依裝置選用。
- 可選 `createOutdoorLight(THREE, TSL, { sun, naturalStars: true })`：以固定方向、錯落的圓點呈現星空，亮度有層次，次像素星點會自動減弱，沿用 `stars` 強度及日夜／雲量淡出。預設仍為原始星空；只有天空節點變更，無額外繪製、貼圖或通道。
- 可選 `createOutdoorLight(THREE, TSL, { sun, cloudLayer: true })`：原本的 `clouds`（0 晴至 1 陰）同時控制可見雲層，雲緣隨太陽方向受光、地平線淡出，夜裡不會變成白雲。也可給 `cloudLayer: { scale: 0.24, strength: 0.8 }`（正數 scale 控制雲團大小，0–1 strength 控制混合，0 不建貼圖）。預設關閉，不動既有光照、霧、反射或地面影子；不是體積雲，也不投雲影。只在天空多取樣一張 256×256 R8 貼圖兩次，無新繪製步驟；卸下此光照零件後呼叫 `light.cloudLayerTexture?.dispose()`。
- 只要數字不要畫面：`outdoorMoment(太陽高度, { clouds, mist })`，不用 three.js。

### 水下（WebGPU）

```js
const under = createUnderwaterView(THREE, TSL, { level: 0, color: [.16, .58, .9], clarity: 1, sun: toSun.toArray(), quality: 弱手機 ? 'low' : 'high', hide: [water.object] });
for (const m of 水底的材質) under.apply(m);     // 光紋；第一次畫之前
under.attach(scene);                            // 霧和背景；遊戲設好自己的 fog、background 之後
scene.add(under.object);                        // 從下面看的水面
under.update(renderer, camera, dt);             // 每格畫之前；回傳 0（水上）到 1
```

- `level` 水面高度、`color` 水色、`clarity` 清澈度（1 = 清澈外海，.3 = 海灣）都能用 `set({...})` 改；晚上把 `light` 調低。光紋用 `causticScale`、`causticStrength`、`causticSpeed`、`causticFade` 調。
- 遊戲自己組霧節點的，不用 `attach`，用 `fogNode(原本的)`、`backgroundNode(原本的)`、`caustics()`（乘在顏色上，水上是 1）。注意：手動掛的背景節點在水上也會畫一次；`attach` 只在水下掛。
- 第一次下水會編水面和背景的著色器，載入畫面裡可以先把眼睛放到水下熱身一次（`warmup`）。
- 不支援舊的 `WebGLRenderer`。水面是一整片：水面上的東西（岸、船身水上部分）從水下看不到，只看到天空。`scene.background` 是圖片時不換（會提醒）。
- 看 `demo/underwaterview.html`。電腦：![電腦](demo/underwaterview-desktop.jpg) 手機直拿：![直拿](demo/underwaterview-portrait.jpg) 手機橫拿：![橫拿](demo/underwaterview-landscape.jpg)

## 山林

```js
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl';                 // r180 以上；renderer 用 WebGPURenderer
const assets = await Partmoor.loadForestPlants(THREE, name => gltf.loadAsync(plantUrl(name)));   // meshmoor nature/forest/<name>.glb，silvergrass 在 nature/
const forest = Partmoor.createForest(THREE, TSL, { area: [-250, -250, 250, 250], assets, height: groundHeight, sun, seed: 7,
  trees: (x, z) => offRoad(x, z) > 5 ? 1 : 0, plants: (x, z) => offRoad(x, z) > 3.5 ? 1 : 0, edge: (x, z) => offRoad(x, z) < 9 ? 1 : 0 });   // edge = 曬得到太陽的路邊：芒草、灌木、野花
scene.add(forest.object); landMesh.material = Partmoor.createForestGround(THREE, TSL, { uniforms: forest.uniforms, cover: forest.coverMap(512), area: [-250, -250, 250, 250], maps: { humus: { c, n }, moss: { c, n } } });
forest.update(dt, camera); forest.setAmount(.6); forest.stats();                                 // 每一幀；手機太卡就少種；三角形數和繪製次數
```

- **沒有邊界的地圖用 `createForestAround`**：不給 `area`，走到哪長到哪，樹種再多也只有兩次繪製（近的一次、遠的照片一次）。`ready(x0, z0, x1, z1)` 說那塊地載好沒有，回傳值變了就重種；座標很大的話給 `origin`，原點搬動時叫 `setOrigin`。影子圖用 `within(公尺)` 只畫近的那幾個。
- 鏡頭跟在人後面：`uniforms.clear.value` 設成比人近一點的距離，擋在中間的枝葉就不畫（`createForestAround`）。
- 地面材質是自己的，遠山樹冠用 `forestCanopy(THREE, TSL, { sun }).crowns(xz, normal, pixel)` 混進去；`createForestGround` 也是用它做的。
- 路邊的坡（長草壓過路緣、灌木、半埋的石頭）：擺放用 `bankRules`，畫用兩個 `createForestAround`（草、石頭各一），一共 3 次繪製。看 `demo/bank.html`；模型在 meshmoor `nature/bank/`。

```js
const rules = Partmoor.bankRules({ height, cover: (x, z) => 0..1, edge: (x, z) => 離路緣幾公尺, dry: (x, z, h) => 0..1 });
const plants = Partmoor.createForestAround(THREE, TSL, { assets: 草和灌木, rules: rules.plants, height, sun, lean: true, sink: 0, farShadow: false, levels: [18, 48, 130], underLevels: [9, 19, 36] });
const stones = Partmoor.createForestAround(THREE, TSL, { assets: 石頭, rules: rules.stones, height, sun, lean: true, solid: true, sink: 0, sway: 0, levels: [14, 40, 120], underLevels: [6, 14, 34], most: [9000] });
```

- `createForestAround` 可以換成自己的擺放規則（`rules`）；`lean` 讓底部貼著斜坡；`solid` 給遠近同一張貼圖的東西（石頭），只畫一次。
- 看實際的樣子：`demo/forest.html`（站在路上、林子裡、空中俯看；500 × 500 公尺，約 1.6 萬棵）。
- 同一個座標永遠長同一棵，隔壁那塊用同一個種子就接得起來。只要規則不要畫面：`forestRules`，不用 three.js。
- 柳杉從海拔 500 公尺開始混進來，竹子在 1,100 公尺以下；`cedar`、`bamboo` 可以自己給。
- 地面網格 `position` 要是世界座標。遠處的地面會抬高到樹冠的高度，`levels` 最後一個數字和 `from` 要對得上。畫出來的樹冠是給 250 公尺以外看的，走到種樹範圍的邊緣會看出是一球一球：範圍要跟著玩家走，或種到走不到的地方。
- 自己改葉子材質的話，不要讓 three.js 翻背面的法線：樹是整棵當一顆球打光，翻了會半棵發黑。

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

名字是陌生人打的，放上網頁要用 `textContent`。成績由玩家的瀏覽器回報，認真改程式的人擋不掉，不要拿來發獎。

## 回報問題

```js
const r = await Partmoor.createReport().send(data, note);     // 玩家按了按鈕才叫：{ code } 或 { error }
// functions/api/report.js
import { report } from '../_lib/partmoor-report.js';
export const onRequest = ({ request, env }) => report(request, env.DB, { game: 'my-game', clean });
```

`clean(data, note)` 由遊戲寫：列出准存的欄位，回傳 `{ data, note, kind }`。沒有讀取的網址，看資料用資料庫自己的工具。

要附畫面：`send(data, note, shot)`，`shot` 是 JPEG 的 data URL；伺服器要給 `shotBytes`，不給就不收。按鈕旁要寫明會送畫面。

## 統計

```js
const stats = Partmoor.createStats({ game: 'my-game' });
stats.event('start'); stats.event('end', 'win'); stats.playing(true);
```

**最省事：`auto: true`，遊戲什麼都不用叫。** 有人碰畫面才算在玩（停手 30 秒就停錶），玩滿 10 秒算一場，程式出錯也會記。想知道「有沒有玩完」再自己加一行 `stats.event('end', 'win')`。

**很多款遊戲收在同一個地方：** 一個網站放後端，`games` 列出所有遊戲，其他遊戲把 `url` 指過去（`createStats({ game, url: 'https://…/api/ev', auto: true })`），跨網站也送得到。站長自己的遊戲已經有這個網站：照 jovenven 的 README「自己的遊戲接統計」加兩行就好。`overview(request, env.DB, env.STATS_TOKEN)` 一次給出每一款的人數、有玩、玩完、停留、回訪、出錯次數。

後端跑在遊戲自己的 Cloudflare 上，**第一次要部署，之後改後端也要**。

想知道玩家在哪一步離開：伺服器設定加 `steps: ['load', 'home', …]`（`events` 要含 `'step'`），遊戲走到時叫 `stats.event('step', 'home', performance.now())`，每次造訪最後到哪一步記在 `pm_last`。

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

## 共用的 PR 檢查

`.github/workflows/web-game-pr-check.yml` 把一款遊戲的檢查分成平行工作（lint、型別、分批測試、打包加效能…），`npm ci` 有快取。遊戲的流程檔這樣接：

```yaml
on: { pull_request: { branches: [main] } }
permissions: { contents: read, pull-requests: read }
concurrency: { group: 'pr-validate-${{ github.ref }}', cancel-in-progress: true }
jobs:
  checks:
    uses: sunososobro-hub/partmoor/.github/workflows/web-game-pr-check.yml@<commit SHA>
    with:
      checks: >-
        [{"name":"lint","run":"npm run lint"},
         {"name":"test 1/2","run":"npm test -- --shard=1/2"},
         {"name":"test 2/2","run":"npm test -- --shard=2/2"}]
  # 分支保護要的名稱放這裡：任何一項紅燈、被取消或沒跑到，這個都紅
  lint-and-typecheck:
    needs: checks
    if: always()
    runs-on: ubuntu-latest
    steps:
      - run: test "${{ needs.checks.result }}" = success
```

釘在 commit SHA，這裡改了不會悄悄影響遊戲；要換版就改呼叫端那一行。分批測試的批數和名稱裡的分母要一起改，少一批就等於少跑。

## 裝置分級

```js
const device = Partmoor.createDevice();   // 載大東西之前；門檻要改就傳 { memory: 4, cores: 6 }
// device.tier: 'weak' | 'medium' | 'computer'；另外有 isPhone、memory、cores、largestPicture（瀏覽器沒說的是 undefined）
const reach = { weak: 2000, medium: 2500, computer: 8000 }[device.tier];              // 每級給什麼由遊戲決定
const quality = Partmoor.createQuality({ start: log.safe ? 2 : device.level, apply }); // 開場紀錄說要輕量就聽它的
```

- 只是開場的第一個猜測，之後交給 `quality` 照幀率調。`level` 預設弱 2、中 1、電腦 0（`levels` 可改）。
- iPhone、iPad 從不說有多少記憶體，一律算 `weak`；手指是主要指標的裝置（含平板）都算手機。
- `quality` 有給 `storageKey` 時，上次記住的等級會蓋過 `start`。

## 用現成還是自己寫（2026-12）

- **不重送資料、留住著色器：自己寫。** three.js 沒有開關可以關掉這兩件事，只能包它內部的函式（r188 看過）；內部變了就原樣照跑。
- **搖桿：用 nipplejs。** MIT、還在維護、不綁框架。它不管手機邊緣返回、切背景放開、滑鼠穿透，由 `input` 補。
- **點一下、直拿橫拿：自己寫。** 手勢套件會跟 nipplejs 搶同一隻手指，這裡只要分出點和滑，十幾行就夠。直橫用瀏覽器內建的 `matchMedia` 和 `resize`。
- **手指測試：用 [Playwright](https://playwright.dev) 送觸控**，這裡只補多指、滑動和按鈕位置的檢查。不包進來，要自己裝。
- **統計：自己寫。** Cloudflare Web Analytics 免費，但還不支援自訂事件，看不到「有沒有開打、玩完沒」。只想看瀏覽量的話用它就好。
- **模型和批次：用 three.js 內建的**（GLTFLoader、InstancedMesh），這裡只補「版本從哪來、抓不到怎麼辦、先方塊後模型」。
- **聲音：自己寫。** howler.js 還堪用，但要的「音速延遲、遠的變悶、每秒上限、現場合成」都得自己加，包起來比直接寫還長。
- **水下聲音：移植 [abyssal-garden](https://github.com/Noniv/abyssal-garden)（MIT）的 `audio.js` 改寫。** 音層和數值沿用；原版自己開 AudioContext、綁它的鏡頭、聲音一直開著，這裡改接 `sound`、由遊戲傳深度和游速、離水就拆掉。
- **一大群人：自己寫。** three.js 沒有內建「骨架動畫加大量複製」；現成的套件多半綁新版 three.js，遊戲還在 r128。
- **水：自己寫。** three.js 的 Water 要把整個場景多畫一次，手機吃不消，也不知道哪裡深哪裡淺。
- **山林：自己寫。** 現成的（ez-tree、three.js 的 BatchedMesh 範例）只管「一棵樹」或「很多個一樣的」，沒有種樹規則、三級換法和遠山。樹的模型在 meshmoor，也是自己做的。
- **連線：自己寫。** PartyKit 接近，但多綁一套部署工具；這裡只要一個檔。
- **自動畫質：自己寫。** drei 的 PerformanceMonitor 做法接近，但要 React。detect-gpu 是用顯示卡型號猜起點，不會隨發燙調整。
- **存檔、亂數、主迴圈、字幕、分享：自己寫。** 每個都只有幾十行，現成套件的重量都在這裡用不到的地方。亂數用公開的 mulberry32 算法。
- **駕駛：自己寫。** 物理引擎的車（cannon-es、Rapier）要整個場景有碰撞體；這裡只要街上開得順、撞到會停，也不綁引擎。
- **限速和每日上限（`guard`、`online`）：自己寫。** Cloudflare 的限速規則在免費方案只有短時間的次數，Worker 的 Rate Limiting binding 也只有 10 秒和 60 秒，都沒有「全部人一天多少」；計數放 D1、合併著寫，約 50 次請求寫一列。
- **固定幀數、開場紀錄：自己寫。** 各幾十行。three.js 和瀏覽器都沒有鎖幀的開關；線上錯誤服務（Sentry 之類）收不到「頁面被手機強制關掉」，因為那一刻沒有任何程式在跑。
- **裝置分級：自己寫。** 幾十行。detect-gpu 靠顯示卡型號查跑分表，要多下載一份表，而 iPhone 不給型號。
- **熱身：自己寫。** three.js 的 `compile()` 不管藏著的燈和陰影用的材質，也不會上傳貼圖；真的畫一次才保險。
- **效能紀錄：自己寫。** stats.js 只給一個即時數字，看不到「卡的那一下在做什麼」，玩家也不能複製給你。
- 水下畫面（2026-12）：three.js 本身沒有現成的水下零件；Abyssal Garden（MIT）是手寫 WGSL、綁自己的引擎，只能改寫，收水色、霧、水面圓窗。它的光紋函式長得像常見的 Shadertoy 範例、原始授權不明，沒有照抄，光紋自己寫。

## 已經踩過的坑
- 手機鎖 30 格以後，自動畫質以為手機很慢，一路降到最低：照真正花的時間換算成沒鎖時的格數再給 `quality`（`pace` 的 `ticks`）。
- 鎖幀用「離上一格夠久才跑」會越跑越慢（60 Hz 上變成 20 或忽快忽慢）：要對著節拍算，差 4 毫秒內都算準時（`pace`）。
- iPhone 記憶體不夠時直接關掉頁面再重開，沒有錯誤也沒有事件：先寫下「正在玩」，正常離開才改掉，下次看到還在就是斷掉（`startlog`）。

- 排行榜每開一局都把留著的局號整張比一次，局數越多越貴：改成只看過期的；總人數超過 500 人一分鐘才數一次。房間連上就被踢會一直重連：撐過 5 秒（`steadyMs`）才把重試次數還回去。上限和清單看 [docs/quota.md](docs/quota.md)。

- TSL 裡有名字的函式（`setLayout`），同一個著色器出現兩份就編不過：`groundNodes` 同一份 three.js 只做一套，叫幾次都拿到同一套。

- `loader` 換版本前會丟掉整個 `globalThis.Partmoor`：遊戲打包在裡面的其他零件跟著不見。這種遊戲給 `keep: true`。

- 加長袖時手臂的布直接沿用皮膚的 UV 會染上膚色；袖子和手要切成兩片，各用各的圖。

- 台灣連 Cloudflare 免費方案常被接到美國，來回 0.14 秒、每秒約 1 MB：7 MB 的遊戲第一次開要 8 秒，在自己電腦上看不出來。只等小圖就放人進場（`stream`），彼此不相干的下載同時開始，不要一個等一個。測試時要模擬慢網路。
- 手指從左邊緣開始滑，手機會當成返回：離邊緣 20 px 內不收。
- 切到背景或開選單時手指、按鍵還按著，回來角色自己走：一律放開。
- 長按按鈕跳出「全選」，按壓還被系統中斷：擋掉選字和長按選單。被系統中斷的按壓標成 `cancelled`，不要當成放開射擊。
- 轉向後有些手機先回報舊的大小：`screen` 過一下再看一次，真的變了才通知。
- 直拿時跳出鍵盤，剩下的畫面變成寬的，被當成橫拿：正在打字而且寬度沒變，就不算轉向。
- 觸控筆電說自己是滑鼠：第一次用手指碰到畫面就改成手機的操作。
- 直拿橫拿用同一個上下視角，直拿像從鑰匙孔看出去：照左右寬度算，再夾在上下限之間。
- 點一下只在右半邊有用，因為左半邊被搖桿收走：在搖桿之前先看。一隻手指走路時，另一隻點也要算；兩隻拇指輪流快點，每一下都算。
- 動作按鈕在小螢幕上蓋住三行字幕或儀表：量到重疊就往上移。字幕淡出時不動，免得按鈕在拇指下跳來跳去。
- 斜走比直走快；在名字欄打字，角色跟著走。
- 設定檔打錯一個字整個遊戲壞掉：只收名單上的數字，錯的那一項忽略，用前一層的值。
- 載入畫面卡住不動，玩家以為當掉：兩步之間用 CSS 慢慢前進，主程式忙的時候也會動。
- 陰影蓋整張地圖會糊成一團，跟著鏡頭走又會閃：只平移、對齊陰影格，邊界漸淡。
- 亮度倍率每格一直乘上去，畫面越來越亮：要在遊戲設完當格的燈光之後才乘。
- iPhone 回到前景後，聲音只能在點擊當下恢復；來電時狀態是 `interrupted`，不是 `suspended`。
- 批次畫的東西轉個頭整批消失：three.js 只拿第一個的位置判斷在不在鏡頭裡，要關掉這個判斷。
- 模型庫搬了資料夾，遊戲就找不到模型：用檔名找，不要寫死路徑。
- 切回分頁那一格時間超長，角色瞬移：每格時間設上限。
- 切背景被誤判成裝置太慢，畫質一路掉。
- 畫質記住就永遠回不去：只記 12 小時。
- 在卡與不卡之間來回跳：升回去又變慢，下次等待加倍。
- iPhone 低耗電模式鎖 30 fps，降畫質也沒用：認出來就還原。
- 統計每個事件寫一列會吃光免費額度：30 秒一包，按天加總。
- 陌生人亂送事件名稱灌爆資料表：只收名單上的，標籤種類有上限。
- 查統計的金鑰放在網址會留在紀錄裡：只收標頭。
- 腳踩地時鎖住腳踝，腳跟抬起那半步就會打滑或膝蓋亂抖：腳踝本來就會動，要鎖的是碰到地的那一點（先腳跟、後腳掌）。`motion` 這樣做，測試量每公尺滑多少。
- 骨架模型直接 `clone()`，每個人都掛在第一個人的骨頭上，一起動：`crowd` 會替每個人重接骨架。
- 人躺下時包圍球還停在站姿，走近就整個人消失：`crowd` 把包圍球放大到躺著也算在內。
- 真的人物模型帶表情變形，加上每人的資料就超過顯示卡 16 個欄位，整批不見：`horde` 關掉變形。方塊人測不出來，要拿真模型測。
- 染軍隊顏色連臉一起染紅：`horde` 用 `tinted` 指定哪些部位染。
- 水面只倒映天空顏色，晴天缺少沿波峰移動的日光亮帶：可選 `water.sunGlint`（建立時的參數），不另畫一次場景。
- 煙塵用「點」畫，中心一出畫面整團消失：`particles` 改用面。
- 上千支箭同時響會爆音又卡：`sound` 每秒有上限，總輸出有壓縮。
- 水下聲音接在 `sound.out` 上，遊戲一叫 `muffle` 就把氣泡和水聲一起悶沒了：接 `sound.direct`（`underwater`）。
- 斷線重連變成新玩家、房主換人：`room` 給每個位子一把鑰匙，回來還是同一號。
- 房間睡著再醒，記憶體裡的訊息數歸零，總管就一直多扣：`room` 把數字記在每條連線上，睡醒還在。
- 額度滿了直接回 503，瀏覽器看不到原因，一直重連反而更花額度：`room` 先接起來說 `busy` 再關，遊戲就不再試。
- 房間數滿了，拒絕開新房時連要回舊房的人也擋 30 秒：只有整天額度用完才記住「滿了」。
- 別人的位置只用滑的追，跑步時永遠落後半公尺多：`follow` 先照速度帶著走，再修正誤差。
- 同一局成績同時送兩次都算數：`board` 讀出和刪掉那一局是同一個動作。

- 無痕視窗或 App 內建瀏覽器擋掉存檔，一讀就整個遊戲掛掉：`save` 不會丟錯，這次玩還記得。
- 空間滿了寫不進去，下次讀到舊的值：`save` 這次先記在記憶體，蓋過舊的。
- 用 `Math.random` 擺地圖，兩台手機看到的不一樣；多擺一棵樹，後面的房子全部移位：`random` 用種子，每件事 `fork` 一份。
- 120 Hz 手機跑得比較快、跳得比較高：`loop` 每步時間固定。
- 在步驟裡重新開始一局，變成兩個主迴圈一起跑：`loop` 只認最後一次 `start`。
- 暫停時字幕自己跑完：`caption` 暫停就不計時。
- 關掉分享視窗跳出「分享失敗」：那是玩家自己關的，`shareIt` 回 `closed`。
- `sendless` 只送改到的那一段之後，手上留的副本是舊的：要丟掉，不然值改回原樣時不會送，顯示卡停在舊值。
- 熱身時把藏著的燈也打開，燈數變了，做好的材質全部不能用：`warmup` 不動燈。
- `WebGPURenderer` 的影子圖，只有畫到「會被影子照到的東西」才會重畫，而且瀏覽器一格只畫一次：`warmup` 熱影子時旁邊放一個接影子的，一格一個。
- `InstancedMesh` 的數量寫在 WebGPU 的著色器裡，熱身時畫 1 個，正式出場又編一次：`warmup` 用滿的數量編。
- `WebGPURenderer` 的 `info.render.calls` 從開頁一直加上去，`info.programs` 沒有：`timing` 改看 `drawCalls` 和 `memory.programs`。
- 圖片越慢、一格補越多張，結果更慢：用 `budget` 限時間，不要照經過的時間算張數。
- 最輕的畫面剛好跑 30 格，被當成省電模式，跳回最重的就不動了：`quality` 跳回去後看到更慢，就知道不是限速。
- 地面用一種貼圖平鋪，從空中看是一格一格：`layerGround` 同一張用兩種大小疊，第二張轉向，用雜訊換。
- 山體光照太平：`groundRelief` 使用既有 DEM 坡度和光向塑形；設定海拔、距離及日光淡入，頂點算完只需一個插值和線性乘法，避免平地、近景和夜間變色。
- 高山遠處全是同色植被：`groundAlpine` 接收遊戲的海拔、坡度、距離、土地使用、色盤；與 `groundAlpineShare` 共用過渡公式。可用 `bounds: [minX, minZ, maxX, maxZ]` 與 `enabled` 限制區域；不讀新貼圖。若已有 TSL 同名雜訊函式，傳入第四參數（CPU 第三參數為相應數值噪音），避免重複定義。僅 WebGPURenderer（含 WebGL2 fallback）。
- 海拔積雪切出一道白線，遠看細斑閃爍：`groundSnow` 讓雪線隨世界位置和坡度變化，細斑小於像素時漸淡，過渡區外不算雜訊；海拔與位置必須使用同一套公尺尺度，雪區範圍由遊戲決定。
- 星空看起來像白色方形像素：選用 `naturalStars`，星點有圓形漸層、錯落位置及亮度分布；預設及其他光照不變。
- 夜間全畫面曝光拉高，星空也洗白：選用 `nightFill` 只補物體的陰影光，白天與預設模式維持原樣。
- 用 `outdoor` 的空氣（`airNode`）時，不透明的東西透明度那一格放的是別的數字；材質又開 `alphaToCoverage` 的話，草和樹會變半透明，看得到後面的地：`createForestAround` 給 `coverage: false`（`forest`）。
- 一幀很慢就在下一幀多種一點：畫面卡一次，後面跟著再卡一次，手機開場多停約 0.3 秒。要連續四幀都慢才多種（`forest`）。
- 樹種在格子中間再亂數一點，斜看還是一排一排：亂數要鋪滿整格（`forest`）。
- 材質不透明時 alpha 沒人用，可以拿來帶「這個顏色有幾成是環境光」，後面的接觸陰影才不會把曬到太陽的地方也弄髒；直接畫到畫布時要寫回 1，不然網頁底色會透上來（`outdoor`）。
- 天空的細節不要掛進 `skyAt`：地面霧與每個受光材質也會呼叫它，雲層只在 `skyNode` 繪製，手機才不必每個像素都多取樣（`outdoor`）。
- WebGPURenderer 的普通材質，自己加的 `uniform` 改了值也不會更新（它只看材質自己的屬性）：每一幀會變的要 `.setGroup(renderGroup)`，也省掉每個物件各傳一次（`outdoor`）。
- 車貼著牆一直磨，每一小步都准許多深一點點，磨久了就鑽進牆裡：已經碰到時不准再深（`drive` 的 `feel`）。
- 上坡起步被坡度往後拉一點點，就被當成「正在倒車」一直踩煞車，永遠起不了步：引擎直接跟坡度對拉，煞車和阻力才是先拉再擋（`drive` 的 `feel`）。
- 倒地的人剛好碰到路緣或樓梯邊，一步之內被推出十幾公分，等於用槍打出去：推出的速度要有上限，畫面上另外把整個人抬到地面上（`ragdoll`）。
- 倒地的人卡在樓梯邊一直抖，永遠不算停：除了看速度，也要看一秒內有沒有真的移動（`ragdoll`）。
- 爬起來時每格把 `man.x` 改成屁股的位置，`motion` 就以為他在走，越走越遠：人的位置定在要站的地方，只動骨頭（`ragdoll`）。
- 手指剛拖完畫面馬上點按鈕，`click` 有時不會來（模擬觸控的 Chrome 抓到的）：遊戲按鈕用 `press`，按下就動作（`demo/ragdoll.html`）。
- 相鄰兩棵同種、同方向，一眼看出是複製的：每 3 × 3 格的方向錯開，測試會抓。
- 遠的樹換成照片以後變禿、變黑：縮小的貼圖把透明門檻放寬，法線朝鏡頭鼓起來。
- 在沒有螢幕的 Chromium 拍 WebGPU 畫布是空白的：畫進 `RenderTarget` 再讀出來；瀏覽器要加 `--use-vulkan=swiftshader --use-angle=vulkan --disable-vulkan-surface`。

### 3D 遊戲在手機上會頓（2026-12 真機紀錄抓到的）

熱身用 `warmup`，量測用 `timing`；其他幾條還沒有對應的零件，寫遊戲時自己守。數字是一款 three.js r128、上千人的戰場遊戲量到的。

- **改一小塊，只算一小塊。** 地形只動一點，卻整片重算法線再整片上傳，每次頓 76～109 ms。只重算動過的頂點和旁邊的三角形，上傳用 `updateRange`。
- **會在中途出場的東西，開場先熱身。** 模型載好了，材質和貼圖仍要等第一次畫出來才編譯、上傳，中途一次頓 140～209 ms。開場就載好，一幀一個零件縮到看不見畫一次；換畫質會換一套著色器，要再熱身一次。
- **看不到的不要算。** 先判斷在不在鏡頭裡，再算姿勢、避讓、矩陣；電腦模擬裡這段少了約六成。判定範圍放寬一點，免得快速轉頭時缺人。有影子的話，鏡頭外的也可能要畫。
- **介面的值沒變就不要寫。** 每格寫 DOM、每格讀 `innerWidth`，都會逼瀏覽器重新排版。視窗大小等 `resize` 時再讀。
- **先量再改。** 每格分段計時（模擬、擺放、繪圖），記下最慢的幾格和當時新編譯的材質數，讓玩家能一鍵複製出來。電腦上常常看不出手機的頓。
- `positionNode` 裡對 `toVar()` 出來的法線再 `.assign()`，那行沒進著色器，翅膀彎了光卻不變：直接換成新的節點值，不要回頭寫同一個變數；用打光的亮度檢查法線（`shoal`）。
- `scene.backgroundNode` 常駐會讓水上多一次繪製（測試抓到的）：`underwaterview` 只在眼睛在水下時掛上去。

## 授權

MIT，見 `LICENSE`。內含的 nipplejs 也是 MIT，見 `vendor/nipplejs.LICENSE`。`underwater` 移植自 abyssal-garden（MIT，Copyright (c) 2026 Maksymilian Dendura），全文在零件檔頭和 `NOTICE`。
- 用文字做的 worker 沒有自己的網址，相對路徑抓不到東西：`pictures` 先換成完整網址再送過去。
