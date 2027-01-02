# 開工先看這頁：有現成的就不要重寫

給所有做遊戲的代理。**開新遊戲**先複製[範本 `template/`](template/README.md)，要接哪些零件看[最短清單](docs/shared-inventory.md#開新遊戲最短清單)，兩個倉庫各拿什麼都在那裡。順序固定，照做：

1. **找**：下面兩張表。程式零件在這裡（partmoor），模型、貼圖、音效在 [meshmoor](https://github.com/sunososobro-hub/meshmoor)。
2. **有就用。** 參數寫在零件檔最上面（在哪個資料夾看 [src/ 目錄](#src-目錄)；拆過的零件看同名資料夾裡），用法在那一類的分冊 `docs/<分類>.md`（[分冊表](README.md#說明書)）。
3. **差一點**（少一個選項、少一個顏色）：去共用倉庫補，只新增、不改舊名字，再回來用。沒有寫入權限就在那個倉庫開一張 issue，遊戲先用現有的。
4. **沒有，但別款也會用到**：做成零件放進共用倉庫，再回來用。
5. **只有這款用得到**（玩法、劇情、關卡）：自己寫。如果跟表裡的東西同類，在 PR 內文留一行 `自己寫 <零件名>：<為什麼現成的不行>`；沒有 PR 就寫在 commit。

不要為了這條去重寫已經能跑的舊程式。要換成零件，另開一張單做。

**不能外流的**：這兩個倉庫都是公開的。私有遊戲的原始碼、企劃、名字不要貼進來，要參考就重新寫一份通用的。遊戲自己寫明「不能外流」的素材，只准拿、不准放。

## src/ 目錄

| 資料夾 | 放什麼 | 零件 |
|---|---|---|
| `src/control/` | 輸入、按鈕、版面、主迴圈 | `screen` `input` `buttons` `pause` `loop` `pace` `menu` `drivepad` `modelist` `spots` |
| `src/control/play/` | 玩的人按鍵做什麼 | `interact` |
| `src/control/view/` | 整個畫面怎麼擺 | `sideways` `homepage` |
| `src/data/` | 存檔、亂數、線上數字、裝置 | `save` `random` `config` `settings` `startlog` `device` `lossrecord` |
| `src/people/` | 人、動作、布娃娃、載具、人群 | `people` `motion` `actors` `stills` `sit` `wear` `ragdoll` `drive` `crowd` `horde` |
| `src/people/move/` | 人在特別的地方怎麼動：游泳、卡住脫困 | `swim` `unstuck` |
| `src/people/look/` | 人的樣子：受光 | `bodylight` |
| `src/people/ride/` | 沿固定路線走的載具、前方的彎、找路、跑一段計分 | `rail` `bends` `route` `course` |
| `src/world/land/` | 地、草、林、水、成批的東西 | `ground` `grass` `forest` `grime` `concrete` `water` `underwaterview` `batch` `shoal` `cables` |
| `src/world/surface/` | 模型的表面：近看才出現的細節 | `detail` |
| `src/world/sea/` | 會起伏的海、拍岸的浪、浪撞上硬東西的水花 | `seawaves` `surf` `seaspray` |
| `src/world/land/mark/` | 地上留下的痕跡 | `imprint` |
| `src/world/sky/` | 天光、室內燈、預烤光照、雨、煙塵、天氣狀態 | `light` `outdoor` `indoor` `bakedlight` `rain` `particles` `weatherstate` |
| `src/av/` | 聲音、鏡頭、字幕、儀表 | `sound` `soundlist` `engine` `radio` `lens` `sight` `caption` `dash` `titlesign` `underwater` |
| `src/av/selfie/` | 自拍和拍照 | `frontcam` `cutout` `portrait` `photo` `phoneturn` |
| `src/perf/` | 畫質、預熱、載入 | `quality` `budget` `warmup` `timing` `stream` `pictures` `sendless` `keepshaders` `loading` `models` |
| `src/perf/load/` | 素材在哪、抓不到怎麼辦；首頁到進場 | `assets` `enter` |
| `src/perf/frame/` | 看一格還剩多少時間調畫面 | `resolution` |
| `src/perf/card/` | 占多少顯示卡記憶體 | `behind` |
| `src/net/` | 房間、排行、統計、分享、斷線退單機 | `room` `follow` `board` `boardview` `stats` `share` `report` `online` `scrub` `weather` |

`src/base/` 不是零件，是零件之間唯一可以共用的小函式（沒有狀態、不碰 three.js 和 DOM；現在有 `math.js`）。零件寫 `import { smoothBetween } from '<相對路徑>/base/math.js'`（可以用 `as` 改名），`npm run build` 把用到的那幾個內嵌進 `dist/<零件>.js`。只有算出來逐位元相同的才合併；著色器字串不合併。零件裡另外從 `TSL` 取同名節點時，引入要改名。

`src/<零件>.js` 是舊路徑的轉接檔，只有一行 `export *`；改東西改資料夾裡那份。`dist/<零件>.js` 沒有分資料夾，而且去掉了註解和空白：要讀程式看 `src/`（[為什麼](docs/tools.md)）。

太大的零件把程式放在零件檔旁的同名資料夾（現在是 `src/world/land/forest/`、`src/world/land/ground/`、`src/world/surface/detail/`、`src/world/land/mark/imprint/`）：零件檔只轉出公開名字，資料夾裡的檔不算零件，打包時併回一個 `dist/<零件>.js`。

## 我要做…… → 用這個（程式）

| 我要做 | 零件 |
|---|---|
| 手機搖桿、拖曳轉頭、滑鼠鎖定、鍵盤走路 | `input` |
| 射擊鍵、長按、拖曳按鈕、按鈕位置、動作按鈕放右手拇指 | `buttons` |
| 手機很多顆按鈕的版面表（位置、大小、上下限）、檢查互相蓋到或出畫面、哪個動作放射擊鍵旁、搖桿推到底放開繼續跑 | `spots`（按鈕有哪些、擺哪裡由遊戲給；接 `buttons` 的 `press`、`input`） |
| 分電腦、手機直拿、手機橫拿，轉向時調版面和視角 | `screen` |
| 手機鎖直向或在別的 app 裡轉不過來：直的網頁也畫成橫的（座標、大小、樣式一起換），哪一頁要直的由遊戲說；全螢幕、鎖橫向 | `sideways` |
| 載入畫面、進度條 | `loading` |
| 首頁到進場：幾樣下載照比重合成一個進度、蓋住畫面直到場景好了（太久就放行、按鍵和手指不穿過去）、重新載入後直接進遊戲或回首頁 | `enter`（畫面用 `loading` 或遊戲自己的；秒數由遊戲給） |
| 載入太久：先用小圖讓玩家進場，大圖和模型在背景補 | `stream` 加 `tools/small.py` |
| 不部署就能調的數字（可分組、清單、成套風格） | `config` |
| 玩家自己改的設定：畫質、音量、開關，存的壞值回預設、改了通知 | `settings` |
| 存設定、最佳成績、玩到哪、裝置編號 | `save` |
| 每次都一樣的亂數（地圖、人群、對戰） | `random` |
| 每個都長得不一樣的台灣路人（編號決定臉、身高、髮型、衣服；可指定性別、年齡、穿外套、長袖；不用 three.js） | `people` |
| 同一顆做好的頭（自己的模型也行）換成不同的臉：臉型、五官、膚色、髮色、禿頭、刮鬍子；載入時算，不多下載 | `people`（`faceOf`、`reface`） |
| 人走路、站、跑、轉身不滑步，每人不一樣；上半身晚一點跟上；動作混合（不用 three.js，WebGPU 也能用） | `motion`（動作在 meshmoor `people_moves.glb`、`people_clips.glb`） |
| 一群人的動作狀態：誰在畫面上、離開再回來、倒地躺一陣沉下去、舉手定住、踩斜坡（不用 three.js） | `actors`（搭 `motion`） |
| 只會畫靜止模型時的走路定格、喪屍步（不用 three.js） | `stills` |
| 人坐著、手握把手、腳踩踏板、過彎往內移（騎車、不用 three.js） | `sit` |
| 貼在人身上、跟著彎的東西：繃帶、傷口、臂章、錶帶（不用 three.js） | `wear`（傷口貼圖在 meshmoor `base/textures/skin/wounds.webp`） |
| 人不像塑膠：皮膚的明暗交界柔和偏紅、布邊有細毛亮邊、頭髮有光帶，一個材質一次畫完 | `bodylight`（three.js r180 以上、`WebGPURenderer`） |
| 遊戲中的選單：後面變暗變糊、大標題、「繼續」大按鈕、畫質分段切換、電腦的鍵帽說明、其他收進「更多」、最下面 GitHub／Support；直拿橫拿都排得下；電腦寬螢幕可分三欄（位置與導航含羅盤、操作與選單、按鍵說明） | `menu`（字、按鈕、顏色、連結由遊戲給；接 `pause`、`input`、`quality`） |
| 整個首頁：一份設定決定背景（選到哪個模式就換哪張圖）、標題、標語、模式（分組、順序、名稱、顯示與否、顏色）、左下和角落放什麼 | `homepage`（清單用 `modelist`，由遊戲傳進來；代號對動作由遊戲給） |
| 首頁模式清單（進遊戲前選模式）：直列大字、選中列亮條、副字、電腦上下鍵和 Enter、手機點了就進、可分組收合，直拿橫拿可捲 | `modelist`（模式用資料給；標題和背景圖由遊戲放） |
| 手機開車：左手拖的方向滑桿、右手油門和煞車踏板（滑著換、煞停後再按才倒車） | `drivepad`（接 `buttons` 的 `press`、`drive` 的 `stepDrive`；字、樣子、死區由遊戲給） |
| 主迴圈，60 和 120 Hz 手機跑一樣快 | `loop` |
| 手機鎖 30 格不發燙；選單、暫停、面板底下少畫 | `pace`（鎖幀時用它的 `ticks` 餵 `quality`） |
| 開場前分出弱手機、中手機、電腦（載多遠、貼圖多大、畫質從哪一級開始） | `device`（每級給什麼由遊戲決定） |
| 手機把頁面關掉也知道上次走到哪；連續失敗先用輕量畫面 | `startlog` |
| 顯示卡斷線時記下最後一分鐘的記憶體、做了什麼、錯誤（讀不到就寫讀不到），可接上次開場紀錄 | `lossrecord`（清理用 `scrub`） |
| 字幕、提示、警告、toast | `caption` |
| 首頁招牌、大標題：毛筆字加厚邊和斜線，改名不用重畫圖 | `titlesign` |
| 角落的儀表板：殺敵、傷害、血量、時間、錢、量表、警示列、標按鍵的按鈕列 | `dash` |
| 上車、開車、騎車、騎重機、下車、駕駛鏡頭；慣性、側滑、壓車、靠壓車轉彎、煞車點頭、上下坡、撞牆反彈和撞擊力道、鏡頭跟著甩和震（不用 three.js） | `drive`（手感給 `spec.feel`、`spec.camera`） |
| 人被撞飛、摔車、倒地：鬆掉、飛出、翻滾、貼地停下，再爬起來或躺著；關節不反折、不穿地、不穿牆（不用 three.js、不用物理引擎） | `ragdoll`（搭 `motion`，也可以自己用） |
| 引擎聲跟著油門和車速走：轉速、換檔、怠速和行駛兩層（或好幾段轉速）各多大聲多快（只算數字） | `engine`（檔位和音高由遊戲給） |
| 火車、電車、雲霄飛車在軌道上跑：加速、煞車、倒車、到端點停住或繞回起點，彎道車身切弦、上下坡俯仰，可接多節；列車行駛聲多大聲、馬達音階、壓過接縫（只算數字，要傳 THREE） | `rail`（路徑點、車長、軸距、加減速、最高速由遊戲給） |
| 騎車、開車前方的路：沿路往前接（圖磚切斷、路口都接得過去）、下一個彎往哪邊、多遠、建議時速；過彎輔助：入彎前自動減速、放開方向時跟著路走（只算數字） | `bends`（路的中心線、留多少餘裕、跟得多緊由遊戲給；跟 `drive` 一起用） |
| 從這裡沿著路走到那裡：找路（單行道、橋上橋下、不想走的路）、還剩幾公尺、有沒有走錯、下一個轉角（只算數字） | `route`（路一塊一塊加進去，由遊戲給） |
| 從起點跑到終點、計時計分：倒數、沿路進度（抄捷徑不算）、每種扣分多少和怎麼不重複扣、整台車跨過地上的線才算、結算和比成績（只算數字） | `course`（路線用 `route`；扣分表、地上哪裡有線、畫面由遊戲給；排行榜用 `board`） |
| 車上電台、店裡播歌：沒人聽也一直播，打開聽到的是歌的中間；每輪每首一次；音量旋鈕（只算時間，不放聲音） | `radio`（亂數傳 `createRandom` 給它） |
| 浮潛：從岸邊走下水、漂著、低頭看水下、憋氣潛一小段、走上岸（只算眼睛高度和氣，不受傷）；要放開停在原深度、看哪裡游哪裡就開 `hold` | `swim`（水深和按鍵由遊戲給；水下怎麼畫、什麼聲音另外做） |
| 第三人稱鏡頭被擋住：樹叢、草、樹幹該變淡多少；矮牆擋住時鏡頭抬高、拉近多少（只算數字） | `sight`（什麼算遮擋、怎麼變淡由遊戲做） |
| 身邊好幾樣東西共用一個動作鍵：挑準心對著的那個 | `interact`（誰在伸手範圍內、提示和按鍵由遊戲做） |
| 推著走卻動不了（卡在家具、牆角）：提示脫困，找最近、不穿牆的空地（只算數字） | `unstuck`（牆和空地由遊戲回答；按鈕和移動由遊戲做） |
| 分享、複製連結、複製成績 | `share` |
| 開場先熱身，中途出現新東西不會頓 | `warmup`（`WebGLRenderer`、`WebGPURenderer` 都行） |
| 邊走邊載：大塊的工作切成小步，每格只花幾毫秒 | `budget` |
| 站著不動也一直重送資料給顯示卡（`WebGPURenderer`） | `sendless` |
| 分頁切到背景還占著幾百 MB 顯示記憶體，開兩三份就不夠用（`WebGPURenderer`） | `behind` |
| 走到新地方、開門才現編著色器而頓一下；好幾種新東西同一格出現卡一秒（`WebGPURenderer`） | `keepshaders` |
| 圖片在旁邊的執行緒開和縮，不卡主畫面 | `pictures` |
| 抓哪裡在卡，讓玩家一鍵複製效能紀錄 | `timing` |
| 太陽、天空、時辰、霧、影子、電影色調 | `light`（`WebGPURenderer` 用 `outdoor`） |
| 陰影不灰不黑、遠山退後、逆光的霧、月光、陰天、牆腳和車底的接觸陰影 | `outdoor`（three.js r188 以上、`WebGPURenderer`） |
| 室內燈光、金屬反光 | `indoor` |
| 拉絲不鏽鋼的牆、電梯門：倒影順著拉絲的垂直方向拉長、霧霧的，有刮痕、手印、微凹；磁磚、磨石子地板的淡淡倒影；燈和門的倒影在對的位置，不每格重畫房間 | `indoor` 的 `createRoomProbe`、`createWearPicture`、`indoorReflectNodes`（three.js r183 以上、`WebGPURenderer` 和它的 WebGL 2；窗玻璃、車漆不在內） |
| 任何 PBR 材質的室內反射自動照自己的粗糙度、金屬度（含貼圖）決定多清楚、多強，不用逐個調 | `indoor` 的 `createRoomProbe`、`indoorReflectNodes().pbrReflect`（同上，`WebGPURenderer`） |
| 不會動的房間、建築要有柔和影子和層次，又不想加即時燈：光先烤成貼圖，日、夜各一張，強度和色調由遊戲給，可以同時亮 | `bakedlight`（three.js r188 以上、`WebGPURenderer`；圖和第二組 UV 用 meshmoor `tools/light_bake.py` 烤；會動的東西照舊用即時燈） |
| 從 R2 載模型、貼圖、音效檔 | `models` |
| 不用 three.js 拿素材：代號對檔案、設定檔換檔、抓不到用打包的備份、遠近三級（只給網址和位元組） | `assets` |
| 很多一樣的東西（牆、椅子、燈） | `batch` |
| 幾十個走近看得清楚的人 | `crowd` |
| 幾百到上千人的軍隊、群眾 | `horde` |
| 煙、塵土、水花、火星、爆炸 | `particles` |
| 下雨 | `rain`（`WebGPURenderer` 給 `TSL`） |
| 天氣怎麼變：晴、雨、雷雨、雪慢慢換；地慢慢濕、慢慢乾，積雪、陣風、閃電；雨、煙塵、雲、霧吃同一份數字，多人同時間同天氣（只算數字，不用 three.js） | `weatherstate`（什麼天氣、濕多快乾多快由遊戲給；真實的風和雪用 `weather`，直接餵進來） |
| 河、池塘、海 | `water` |
| 順著河道流的水面：每處自己的流向、坡度越陡越快越白、貼岸泡沫（`WebGPURenderer`） | `water`（`flowWaterNodes`） |
| 清楚好看的河面：近岸淺綠、河心深藍、倒映天空、碎亮點、斷續白線，順流走；也能當池塘和海（`WebGPURenderer`） | `water`（`clearWaterNodes`，貼圖用 `rippleNoise` 現做；石頭、柱子邊的泡沫和倒映岸上的樹、房子是可選的，用 `drawnBefore`） |
| 真的會起伏的海浪：給風速、風向、湧浪高度和週期（跟 `weather` 同名同單位），靠岸自己收平；查某點水面多高給游泳和船；大風時滿海被風拉開的白沫、浪頭透光；電腦完整版、手機輕量版（`WebGPURenderer`） | `seawaves`（`createSeaWaves`；水色和倒影接 `clearWaterNodes` 的 `waves`，大浪的樣子開 `streaks` 和 `offshore`） |
| 拍岸的浪：靠岸變陡、碎掉、沖上沙灘、退回，留下泡沫和濕沙；範圍跟著玩家走，外面接 `seawaves`；濕沙給地面材質接，浪打到岸會告訴遊戲（放聲音用）；電腦和手機同一種效果（`WebGPURenderer`，沒有 WebGPU 退回原本的海） | `surf`（`createSurf`；風浪數字都在 `seawaves`，水色和倒影接 `clearWaterNodes`） |
| 浪打到堤防、消波塊、礁石往上噴一片水花，飄散、落下、從牆面流回去，水面留白沫；平靜時不噴；每次撞擊給位置和力道（放聲音用）（`WebGPURenderer`，沒有 WebGPU 就什麼都不畫） | `seaspray`（`createSeaSpray`；水是 `surf` 的，牆線和物件位置由遊戲給） |
| 成群的魚、魟魚：一種一次畫完，動作在顯卡算，玩家靠近會散開再聚回來（`WebGPURenderer`） | `shoal`（`createShoal`、`createManta`；模型由遊戲給：面向 +Z、+Y 向上、公尺） |
| 潛到水下：紅色先消失、越深越遠越藍、水底晃動的光紋、從下面看水面是一圈看得到天空的圓窗（`WebGPURenderer`） | `underwaterview`（水上的水面用 `water`） |
| 吊橋的主纜、吊索、拉到岸上的斜纜，也能當電線、纜車索、繩橋：纜繩怎麼垂、吊索在哪、斜纜落在地上哪裡、每一段怎麼擺（只算數字，不用 three.js） | `cables`（桿子和橋塔的模型在 meshmoor `modern/realistic/street/`，由遊戲畫） |
| 草地 | `grass`（`WebGPURenderer` 給 `TSL`） |
| 整片山林：樹、林下、路邊的芒草、遠山的樹冠 | `forest`（three.js r180 以上、`WebGPURenderer`；植物在 meshmoor `nature/forest/`）。開放世界、地圖用 `createForestAround`：跟著鏡頭長，整片兩次繪製；松、檜木、鐵杉、冷杉、木麻黃、紅樹林在 `nature/forest_trees/`，可以晚點再加進來、各有樹距 |
| 路邊的土坡：長草壓過路緣、灌木、半埋的石頭 | `forest` 的 `bankRules` 加 `createForestAround`（植物和石頭在 meshmoor `nature/bank/`） |
| 地面：水泥、土、雜草混在一起，不重複、不用畫遮罩 | `ground`（GLSL，不用 three.js 也行；好幾層一起用 `layerGround`；`WebGPURenderer` 用 `groundNodes`，另有畫線 `paintLine`）；高山植被、岩石過渡用 `groundAlpine` / `groundAlpineShare`，數值由遊戲提供；山脊與山谷坡面明暗用 `groundRelief`（可在頂點算） |
| 近看像雪的雪：陰影偏藍、逆光微透、細碎閃光、風吹的紋路；積多少由外面給（0 到 1），遠處不閃 | `ground` 的 `snowNodes`、`addSnowLight`（`WebGPURenderer`；手機給 `quality: 'low'`；積雪比例可用 `groundSnow`） |
| 舊水泥：碼頭、廣場、路面的水漬和鹽漬、磨白、修補塊和補縫、低處積水（吃共用天氣的濕度）；海堤、擋土牆由上往下的黑水痕、水線青苔、模板線，整面牆照朝向、離水遠近、多潮自動變深變橄欖（`damp`）。近看要立體（縫有深度、崩邊、石子起伏）再加 `concreteClose`。單位公尺，每一層給 0 就不進著色器 | `concrete`（`WebGPURenderer`，搭 `groundNodes`；房子的牆、一般鋪面用 `grime`） |
| 土近看要立體（底層土、泥土路、工地土）：踩實剝落、土塊、乾裂，積水在低處，長草、踩過、有雪的地方自己收平 | `concrete` 的 `soilNodes(…).soilClose`（`WebGPURenderer`）：疊在 `ground` 的 `groundSoil`、`groundTexture` 上，不取代它們；哪裡長草先問 `groundSoilCover` |
| 沙灘、樹林地面近看要立體：風吹的沙紋（靠近水邊變平）；樹根、落葉堆、落葉，積水在低處，踩過、有雪的地方自己收平 | `concrete` 的 `sandNodes(…).sandClose`、`woodlandNodes(…).woodlandClose`（`WebGPURenderer`）：疊在遊戲原本的貼圖上；岸邊的濕沙和泡沫是 `surf` 的 `ground`，不要畫兩次 |
| 碎石、道碴近看要一顆一顆：圓的或有稜角的石頭互相疊、縫裡暗、積水在石頭之間，稀的地方露出土 | `concrete` 的 `gravelNodes(…).gravelClose`（`WebGPURenderer`）：疊在原本的碎石貼圖上；道碴給 `BALLAST` |
| 農田、畦、沙土路近看要立體：一條條犁溝、溝頂土塊、兩條壓實的車痕，水先積在溝裡，條對齊貼圖 | `concrete` 的 `fieldNodes(…).fieldClose`、`trackClose`（`WebGPURenderer`、TSL，也跑它的 WebGL 2；跟土近景同一份土、同一張圖；條距、方向、溝深由遊戲給） |
| 柏油馬路、停車場近看要立體：龜裂、坑洞、補丁沿著車道走，輪子常壓的地方比較平，積水在坑裡，標線跟著裂開 | `concrete` 的 `asphaltNodes(…).asphaltClose`（`WebGPURenderer`）：疊在遊戲原本的柏油上；遊戲自己畫的輪跡、龜裂、補丁交給它，不畫兩次 |
| 路磚、石板近看要立體：磚縫有深度和沙土、高低傾斜、缺角崩邊，積水先在縫裡；縫對齊遊戲自己的貼圖 | `concrete` 的 `pavingNodes(…).pavingClose`（`WebGPURenderer`）：疊在遊戲的方格磚貼圖上，走遠淡回貼圖 |
| 模型近看糊（樹幹、木頭、石頭、金屬、牆）：疊一層近看才出現的細節，只改明暗、法線、粗糙度；底圖夠清楚或走遠就不讀；會轉會搖的東西花紋也不滑 | `detail`（three.js r183 以上、`WebGPURenderer`；地面的近景用 `concrete` 那幾個，不重疊） |
| 牆腳濺泥、雨水流痕、污漬、鋪面的髒斑：顏色、大小、高度、強度都能調，不用貼圖 | `grime`（`WebGPURenderer`，搭 `groundNodes`） |
| 踩過、壓過會留下痕跡再慢慢恢復的地面：雪、沙、泥；腳印、輪胎、滑雪板、拖行都用同一個函式寫進去 | `imprint`（`WebGPURenderer`；回傳高度差、法線、壓實程度給遊戲的材質；什麼時候踩、什麼顏色由遊戲給） |
| 密錄器、監視器那種鏡頭：魚眼、色差、暗角、顆粒、銳化、轉頭的動態模糊；走路和開槍的鏡頭晃動；進出室內的曝光適應 | `lens`（畫面那半要 `WebGPURenderer`；晃動 `createShake`、曝光 `stepExposure` 不用 three.js） |
| 音效、背景聲、遠近左右、爆炸聲、腳步聲 | `sound` |
| 音效清單：代號對到哪幾個素材檔、幾個版本輪流、各自多大聲傳多遠、設定檔換檔、抓不到用備份 | `soundlist`（接 `sound` 和 `assets`；清單和數字由遊戲給） |
| 水下的聲音：悶響、水面聲、划水、氣泡，可加鐘聲、長音、鯨魚；不用音檔 | `underwater`（搭 `sound`） |
| 拍照：把畫好的那一格存成圖、角落放小字、出檔案、下載；圖上疊一個可以拖、兩指縮放、左右翻的圖層（人像、貼紙） | `photo`（分享用 `share`；字由遊戲給） |
| 開前鏡頭，而且保證會關（關閉、切到背景、離開頁面、被系統收走）；開不了時說得出原因：沒有鏡頭、不給權限、在別的 app 的瀏覽器裡、被嵌在別站 | `frontcam` |
| 把人從自己的背景裡切出來，即時、全在裝置上；柔邊、邊緣不留白邊；跑不動自己降級；沒叫它之前什麼都不下載 | `cutout`（MediaPipe，固定版本、逐檔驗證） |
| 按快門那一張的人像去背：髮絲清楚、邊緣沒有原本房間的顏色；在背景執行緒跑一兩秒，超時或失敗就用 `cutout` 那張 | `portrait`（MODNet 加 ONNX Runtime Web，固定版本、逐檔驗證，約 14 MB，叫它才下載） |
| 轉手機，畫面跟著轉（陀螺儀）：自拍時背景像真的站在那裡 | `phoneturn`（只算角度，鏡頭由遊戲轉） |
| 暫停、切到背景、每格時間 | `pause` |
| 手機太卡自動降畫質（分得出程式慢還是顯卡慢） | `quality` |
| 手機跑得動就畫細一點（解析度自己加，晚到先退；不動其他畫質項目） | `resolution` |
| 多少人玩（分得出同一台裝置）、玩多久、有沒有玩完 | `stats` 加 `server/stats.js`（`auto: true` 就不用在遊戲裡叫它；多款收在一起用 `overview`） |
| 漏斗：停在哪一步、每步幾秒、首頁停多久；測試不算玩家 | `stats` 的 `step`、`stay`、`watch`、`hosts`，查詢在 [net.md](docs/net.md) |
| 多人連線、房號、斷線重連 | `room` 加 `server/room.js` |
| 連線只用免費額度：每日上限、同時幾間、閒置收房、匿名用量 | `server/gate.js`（接在 `server/room.js` 的 `gate`） |
| 看得到別的玩家在哪，又少送訊息：只在猜錯時才送，中間自己補 | `follow`（只有數字，不用 three.js） |
| 排行榜（送收和後端） | `board` 加 `server/board.js` |
| 排行榜畫面：填名字（記住、可略過、手機鍵盤不擋）、名次、前幾名 | `boardview`（搭 `board` 用；分數怎麼寫由遊戲給） |
| 公開的後端接口：每人每分鐘、每天總量的上限，擋住被打爆和燒光免費額度 | `guard`（`server/guard.js`，先看 [docs/quota.md](docs/quota.md)） |
| 伺服器滿了或連不上就自動退成單機，不一直重試 | `online`（搭 `server/guard.js`；排行榜把它傳給 `createBoard({ online })`） |
| 玩家按一下回報問題（斷線、卡頓），只送白名單欄位 | `report` 加 `server/report.js` |
| 真實天氣：某片海現在的風和浪、山上的氣溫和積雪；抓不到就用遊戲的預設值並標明不是即時（非商用，畫面要標來源） | `weather` 加 `server/weather.js`（接在 `guard` 後面；地點和預設值由遊戲給） |
| 回報送出前清掉網址參數、座標、信箱、長數字，只留列出的欄位（頁面和伺服器同一份） | `scrub` |

除了 `light`、`outdoor`、`indoor`、`models`、`batch`、`crowd`、`horde`、`particles`、`rain`、`water`、`underwaterview`、`grass`、`grime`、`concrete`、`imprint`、`lens`、`forest`、`warmup`、`sendless`、`keepshaders`、`behind`、`bodylight`、`shoal`、`rail`、`seawaves`、`surf`、`detail`、`seaspray`、`bakedlight` 要 three.js，其他任何網頁遊戲都能用。

## 會連到伺服器的，先看這頁

[docs/quota.md](docs/quota.md)：免費額度有多少、哪些寫法會燒光、上線前的檢查清單。

## 找模型、貼圖、音效

```sh
git clone -q --depth 1 --filter=blob:none --no-checkout https://github.com/sunososobro-hub/meshmoor /tmp/meshmoor
git -C /tmp/meshmoor ls-tree -r --name-only HEAD | grep -iE 'lantern|lamp' | grep -vE '_(mid|far)\.'     # 用英文名找
git -C /tmp/meshmoor grep -n '燈' HEAD -- '*index.json'                                                  # 用中文名找
```

`base/` 是每款都能用的貼圖和音效，`styles/<題材>/<低模或寫實>/` 是模型。換個檔名、換個題材也找一下：同一個東西常常只是名字不同。要放新的，先看 meshmoor 的 `docs/tree-rules.md`。

## 自動檢查

`scripts/reuse-check.mjs` 看這次改動有沒有**新增**同類的東西（自己開聲音、自己接搖桿、自己開連線、直接放模型檔……）。有、又沒寫 `自己寫 …`，就不過。舊程式不算，搬動也不算。

`scripts/quota-check.mjs` 用同一個方式擋**新增**的燒額度寫法（定時連線、無限重試、關掉快取、每次都寫 KV、沒上限的公開接口、太密的排程）；真的需要就寫一行 `額度 <名稱>：<為什麼>`。已經接了下面 `reuse` 的遊戲會自動一起跑。

`scripts/needs-check.mjs` 檢查零件要的素材在不在某一版 meshmoor（清單 `needs.json`，用法見 [docs/tools.md](docs/tools.md#素材清單和檢查)）；要自己跑，還沒接進 CI。

```sh
node reuse-check.mjs --base origin/dev --body "PR 內文"     # 在遊戲的資料夾裡跑
```

遊戲要裝的話，加一個檔 `.github/workflows/reuse.yml`：

```yaml
name: reuse
on:
  pull_request: { types: [opened, synchronize, reopened, edited] }
permissions: { contents: read }
jobs:
  reuse: { uses: sunososobro-hub/partmoor/.github/workflows/reuse.yml@main }
```
