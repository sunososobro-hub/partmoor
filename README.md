# partmoor

網頁遊戲共用零件。點圖看那個零件的程式。

| | |
|:-:|:-:|
| [![河面](docs/readme/water.gif)](src/world/land/water.js)<br>河面 `water` | [![水下畫面](docs/readme/underwaterview.gif)](src/world/land/underwaterview.js)<br>水下畫面 `underwaterview` |
| [![山林](docs/readme/forest.gif)](src/world/land/forest.js)<br>山林 `forest` | [![魚群、魟魚](docs/readme/shoal.gif)](src/world/land/shoal.js)<br>魚群、魟魚 `shoal` |
| [![草](docs/readme/grass.gif)](src/world/land/grass.js)<br>草 `grass` | [![大群人](docs/readme/horde.gif)](src/people/horde.js)<br>大群人 `horde` |
| [![撞飛倒地](docs/readme/ragdoll.gif)](src/people/ragdoll.js)<br>撞飛倒地 `ragdoll` | [![開車](docs/readme/drive.gif)](src/people/drive.js)<br>開車 `drive` |
| [![煙塵](docs/readme/particles.gif)](src/world/sky/particles.js)<br>煙塵 `particles` | [![雨](docs/readme/rain.gif)](src/world/sky/rain.js)<br>雨 `rain` |
| [![日夜打光](docs/readme/light.gif)](src/world/sky/light.js)<br>日夜打光 `light` |  |

畫面都是本庫零件在 `demo/` 頁實際跑出來的（瀏覽器軟體渲染、WebGL 2，不代表真機畫質和效能）。

<details>
<summary>全部零件、說明書、放進遊戲的方法</summary>

Small shared parts for browser games: screen shape, controls, buttons, loading screen, online settings, outdoor and indoor lighting, models from the shared library, pause, automatic picture quality, anonymous play counts, 3D sound, big animated armies, dust and spray, rain, water, the view under water, grass, online rooms, high scores, saves, repeatable chance, the main loop, captions, a corner panel for numbers, sharing, warming up the graphics card, frame timing, work spread over frames, a steady frame rate for phones, a note of how far the last start got. No framework. Code comments are in English; this page is in Traditional Chinese.

**做遊戲的代理先看 [PARTS.md](PARTS.md)**：我要做什麼、用哪個零件、模型去哪找。開新遊戲複製[範本](template/README.md)，清單在[這裡](docs/shared-inventory.md#開新遊戲最短清單)。

網頁遊戲共用零件。每款遊戲都要、又跟玩法無關的東西放這裡，修一次，大家都用到。遊戲只拿自己要的那幾個檔。

| 零件 | 做什麼 | 底子 |
|---|---|---|
| `screen` | 分得出電腦、手機直拿、手機橫拿，轉向時通知遊戲；算出適合這個形狀的視角 | 自己寫 |
| `sideways` | 手機直拿也畫成橫的：畫面轉 90 度，座標、大小、直橫條件一起換；電腦和平板不動；全螢幕和鎖橫向 | 從屍戰鬼島搬來（MIT） |
| `input` | 手機搖桿和拖曳轉頭、滑鼠鎖定、鍵盤，合成一個 `move`；分得出點一下和滑動，點在搖桿區也算 | [nipplejs](https://github.com/yoannmoinet/nipplejs) 加一層 |
| `buttons` | 長按不會變成選字、按住／拖曳／放開、按鈕位置大小透明度；動作按鈕放在右手拇指的位置，避開瀏海、字幕和儀表 | 自己寫 |
| `spots` | 按鈕版面表算出方框、互蓋和出畫面檢查、挑射擊鍵旁的動作、搖桿推到底放開繼續跑 | 從鐵皮末日搬來，自己寫；疊在 `buttons`、`input` 上 |
| `loading` | 載入畫面：照真的進度走，載不到就出現重新整理 | 自己寫 |
| `enter` | 首頁到進場：進度照比重合併、進場遮罩何時收何時放行、擋住按鍵和手指、下次開啟做什麼（只用一次） | 自己寫，做法來自鐵皮末日；搭 `loading` |
| `config` | 讀線上設定檔，只收列出來的數字（可分組、清單），超出範圍夾回；成套風格疊上去 | 自己寫 |
| `settings` | 玩家設定：照一張表檢查存過的值，不合回預設，改了通知 | 自己寫 |
| `light` | 戶外打光：時辰（日月星、天空、霧、曝光）、電影色調、分層薄霧、跟著鏡頭的清楚影子、亮度倍率 | 自己寫，給 three.js |
| `outdoor` | 戶外光照（WebGPU 版的 `light`）：陰影裡有天光和地面反上來的暖光、逆光發亮的霧、遠山一層一層退後、低處的薄霧、月光和星星、陰天、電影色調；可再加接觸陰影、反彈光、光束、光暈 | 自己寫，給 three.js r188 以上的 `WebGPURenderer`；接觸陰影、光暈用 three 的 GTAO、Bloom |
| `models` | 從 R2 抓 meshmoor 的模型：版本由 meshmoor 決定，換模型不用改遊戲；抓不到就留著原本的方塊 | three.js 的 GLTFLoader 加一層 |
| `assets` | 代號或路徑回素材網址清單（最好的在前）：設定檔換檔、打包備份、`_mid` `_far`、缺檔只報一次 | 自己寫，從鐵皮末日搬來；不綁 three.js |
| `batch` | 幾百面牆、幾百張椅子一次畫完；每一個可以有自己的亮度，之後還能單獨晃動或藏起來 | three.js 的 InstancedMesh 加一層 |
| `crowd` | 很多個會走會跑的人：每人自己的骨架和節奏，換裝或變殭屍不跳動，遠的自動換簡單模型、少算動作 | three.js 的 AnimationMixer 加一層 |
| `horde` | 幾百到上千個會動的人一起畫：動作先算好存成一張圖，每人不用自己的骨架；近看的那幾個用 `crowd` | 自己寫，給 three.js |
| `particles` | 煙塵、濃煙、水花、火星，幾百顆一次畫完 | 自己寫，給 three.js |
| `rain` | 跟著鏡頭的雨，一次畫完，不吃主程式時間；`WebGPURenderer` 也能用（給 `TSL`） | 自己寫，給 three.js |
| `weatherstate` | 一份天氣狀態：雲、霧、雨、雪、風（有陣風）、地濕、積雪、閃電，名字和範圍跟 `rain`、`particles`、`outdoor` 一樣，不用換算；60、120 格和多人同時間都是同一個結果，能存檔接著跑；只算數字 | 想法和表格改寫自 [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS)（MIT）；不整包用，它的天空、雲、聲音跟 `outdoor`、`sound` 重複 |
| `water` | 河、池塘、海：波紋、倒映天色、岸邊變淺、石頭和船旁的水沫 | 自己寫，給 three.js |
| `underwaterview` | 水下畫面：水色和霧（紅光先消失、越深越遠越藍）、套在遊戲材質上的水底光紋、從水下看的水面（圓窗和晃動）；鏡頭穿過水面平順切換，水上不多畫任何東西；手機有低檔 | TSL，給 three.js r180 以上的 `WebGPURenderer`；水色、霧、圓窗改寫自 Abyssal Garden（MIT），光紋自己寫 |
| `water`（`flowWaterNodes`） | 流動水面：每處各自的流向和坡度，波紋、亮暗條紋、白水、貼岸泡沫，遠海接得上；只畫表面，回傳顏色、粗糙度、法線給遊戲的材質。顏色和流速都能調。水在哪、多高、往哪流由遊戲決定 | 從鐵皮末日搬來，TSL，給 three.js r180 以上的 `WebGPURenderer`；靜水和顏色源自 Streets GL（MIT） |
| `water`（`clearWaterNodes`） | 清楚的河面：深淺水色、菲涅耳天空反射、三層會重新長出來的波紋、風斑、斷續泡沫，沿流向走。不用倒影相機、不多畫一次場景，一格一格的地圖也能用；回傳顏色、反射光、粗糙度、法線給遊戲的材質。可選：石頭邊泡沫、倒映畫面上岸邊的東西、山溪順流的白水 | 從 [Cozywater](https://github.com/LeanEntropy/cozywater) 0.4.4（MIT）移植畫法；倒影走光線的做法參考 three.js 的 SSRNode（MIT）。不整包用：它自己管一片有邊界的水、深度圖和倒影相機，接不上圖磚 |
| `grass` | 鏡頭周圍的草：同一個地方永遠長同一叢，遠處慢慢變少，會隨風擺；可換成 meshmoor 的草；`WebGPURenderer` 也能用，人走過會撥開 | 自己寫，給 three.js |
| `seawaves` | 會起伏的海：風速、吹送距離、湧浪高度和週期算出來的浪，給頂點位移、法線、浪花；照水深收到 0；查某點水面高度。完整版用運算著色器做 FFT，輕量版 16 道波相加 | 頻譜和 FFT 移植自 [web-ocean](https://github.com/Noniv/web-ocean)（MIT）；給 three.js r180 以上的 `WebGPURenderer`，完整版要 r183 |
| `surf` | 拍岸的浪：玩家四周 64 公尺見方用淺水方程一格一格算，會碎、會沖上沙灘再退回，留下泡沫和濕沙；跟著玩家搬，外面接 `seawaves`；回報哪裡剛被浪打到、多大力。電腦 20 公分一格，手機 40 公分 | 解法、泡沫、白頭、水花移植自 [three-waterworks](https://github.com/voyager-so/three-waterworks)（MIT）；要 WebGPU 和 three.js r183 以上，不然就是原本的海 |
| `seaspray` | 浪撞上硬東西的水花：給牆線和物件的位置，照 `surf` 那片水的深度和流速算每一點被打多重，夠重才噴；水幕撕成水絲和霧、隨風飄、不穿過牆、從牆面流回去，落回水面留白沫；回報打在哪、多大力。同時噴的量有上限，手機檔量少、樣子一樣 | 水花怎麼飛、怎麼打光移植自 [three-waterworks](https://github.com/voyager-so/three-waterworks)（MIT）；要有 `surf`（WebGPU、three.js r183 以上），不然什麼都不畫 |
| `shoal` | 魚群和魟魚自己游：繞圈、擺尾、拍翅、轉彎傾斜，避開玩家再聚回來；一種一次畫完，每格不逐隻算 | 游法改寫自 Abyssal Garden（MIT），避開是自己寫；給 three.js r180 以上的 `WebGPURenderer` |
| `cables` | 纜繩：主纜的弧度、吊索的位置、斜纜落地的地方、每段桿子怎麼擺；吊橋、繩橋、電線都能用。只算數字 | 自己寫（拋物線和一個擺桿子的矩陣，沒有值得包的套件） |
| `forest` | 整片山林：給範圍、地面高度、種子，長出疏密不一的樹和林下；近的有枝有葉，遠的是照片，換的時候不跳；葉子透光、隨風動；再遠直接在地面畫樹冠 | 自己寫，給 three.js r180 以上（WebGPU，不支援就自動退 WebGL 2） |
| `ground` | 地面：幾張貼圖照雜訊混，接縫處高的先露出來；水泥地的格線、污漬、縫裡的草；`groundSoil` 給 `block` 和 `usageAt` 時鋪面整塊鋪或整塊不鋪、外圈缺塊缺角、泥土蓋到磚邊；一張貼圖鋪兩次看不出重複；`layerGround` 疊任意幾層並帶法線，還能蓋到路緣上。純 GLSL，另有 three.js 的接法；`groundNodes` 是同一套算式的 TSL 版（`WebGPURenderer`），多一個畫線；`snowNodes`、`addSnowLight` 是雪的表面：藍陰影、透光、閃光、風吹的紋路 | 自己寫，任何 WebGL 2 都能用 |
| `grime` | 髒污：牆腳濺的泥、雨水往下流的痕、污漬、鋪面上的大塊濕斑和小斑；顏色、大小、泥的高度、每一種的強度都是參數，也能給 uniform 邊玩邊調；回傳一個乘在顏色上的值，哪面牆髒由遊戲用 `strength` 決定 | 從鐵皮末日搬來，TSL，給 three.js r180 以上的 `WebGPURenderer` |
| `concrete` | 舊水泥的風化。地面：邊緣不規則的水漬、乾掉的邊線、鹽漬、磨白、修補塊、補縫、低處積水；立面：黑水痕、青苔、模板線，選配整面的潮濕舊色（背光、靠水深而偏橄欖，向陽、牆頂淺而偏暖）。回傳顏色倍率、粗糙度、坡度（給法線），哪裡是水泥、多舊、多濕由遊戲決定；遠處淡成平均色，不閃。`concreteClose`（選配）是鏡頭附近的立體：板縫有深度、崩邊、缺角、裂縫、板和板的高低差、石子起伏，走遠淡回原本的畫法。`soilNodes` 的 `soilClose`（選配）是土的近景，同一套引擎、同一張圖：踩實的土、鬆土塊、乾裂照比例混，積水在低處，草、踩痕、雪蓋到的地方自己收平。`gravelNodes` 的 `gravelClose`（選配）是碎石和道碴的近景：一顆一顆、有大有小、互相疊，稀的地方露出土。`fieldNodes` 的 `fieldClose`、`trackClose`（選配）是農田的犁溝和畦、沙土路的兩條車痕，吃同一份土，對齊遊戲貼圖的條。`pavingNodes` 的 `pavingClose`（選配）是路磚和石板的近景：磚縫對齊遊戲的貼圖，縫有深度和沙土，高低、傾斜、缺角、崩邊。`asphaltNodes` 的 `asphaltClose`（選配）是柏油的近景：龜裂、坑洞、補丁沿著馬路走，路面漆跟著裂開、坑裡沒有漆。`sandNodes` 的 `sandClose`、`woodlandNodes` 的 `woodlandClose`（選配）同一套：沙地的風紋（靠近水邊變平）、樹林地面的樹根、落葉堆和一片片落葉 | 自己寫，TSL，給 three.js r180 以上的 `WebGPURenderer`；近景那層改寫自 [GroundsJS](https://github.com/maxliebscher/GroundsJS)（**Apache-2.0**） |
| `detail` | 模型表面近看才出現的細節（樹皮、木紋、石粒、金屬刷痕、粉牆）：一張圖五層大家共用，貼在物件自己的公尺上，轉動、搖動不滑；底圖夠清楚或走遠就不讀；不開等於原樣 | 自己寫，給 three.js（`WebGPURenderer`，r183 以上）；內建的 `triplanarTexture` 固定讀三次、不會淡出 |
| `imprint` | 地面的踩痕：腳、輪胎、滑雪板、拖行蓋上去，記住壓多深、旁邊隆起多少、壓實多少，照每種地面自己的速度恢復；跟著玩家走的一塊，沒人踩就不畫也不佔記憶體；回傳高度差、法線、壓實程度給遊戲的材質 | TSL，給 three.js r180 以上的 `WebGPURenderer`；改寫自 [snowflow_demo](https://github.com/Noniv/snowflow_demo)（MIT） |
| `bodylight` | 人身上的光：皮膚、布、頭髮在同一個材質裡各照各的方式受光，不多一次繪製；數字都能調，`strength` 0 等於原樣 | 自己寫，給 three.js（`WebGPURenderer`）；內建的 `MeshSSSNodeMaterial`、`sheen` 要換材質，也不能一個材質分三種 |
| `lens` | 胸前小鏡頭看到的畫面：魚眼、色差、暗角、顆粒、銳化、動態模糊，每個強度都能調，也能給 uniform 邊玩邊調，全關等於原畫面；`createShake` 算走路、轉身、急停、開槍的晃動，`stepExposure` 算進出室內要適應一下的亮度；誰看得到、畫面上的字、著色器壞掉怎麼辦由遊戲決定 | 從鐵皮末日搬來，TSL，給 three.js r180 以上的 `WebGPURenderer`；晃動和曝光只有數字 |
| `sound` | 聲音：點一下解鎖、遠近左右、遠的比較慢到也比較悶、同時太多會擋、音量（總的和分組）和靜音、整體悶住（`muffle`，接在 `direct` 的聲音不悶）；放檔案或現場合成 | 自己寫，用瀏覽器的 WebAudio |
| `soundlist` | 音效清單：代號 → 檔案（可多個）、音量、距離；設定換檔；搭 `assets` 抓素材庫和打包備份；放的還是 `sound` | 自己寫，從鐵皮末日搬來 |
| `underwater` | 水下聲音：悶響、水面聲（越淺越大）、划水（跟著游速）、氣泡；鐘聲、長音、鯨魚各自可開，預設關。走 `sound` 的總音量、點擊啟動和暫停；在水上什麼都不跑 | 移植改寫自 [abyssal-garden](https://github.com/Noniv/abyssal-garden) 的 `audio.js`（MIT） |
| `bakedlight` | 靜態場景的預烤光照：柔和的影子、窗光、彩色牆面反過來的光，都先算進貼圖；日、夜各一張可以照比例相加，不加即時燈、不多畫一次 | 自己寫，給 three.js（`WebGPURenderer`，r188 以上）；圖用 meshmoor 的 `tools/light_bake.py` 烤 |
| `indoor` | 室內燈光開場先算好、乘進零件，不用即時燈；給金屬和大理石一個能反光的房間；拉絲不鏽鋼（拉長霧化的倒影、刮痕、手印、微凹）和地板的淡淡倒影，房間只拍一次、不每格重畫 | 自己寫；倒影要 `WebGPURenderer` |
| `pause` | 暫停原因、切到背景、聲音跟著停和恢復、時間不暴衝 | 自己寫 |
| `menu` | 遊戲中的選單：暗化模糊的畫面、大標題、繼續、畫質切換、鍵帽說明、「更多」、底部連結、電腦寬版三欄；開著時暫停、不吃按鍵 | 自己寫；版型參考 [abyssal-garden](https://github.com/Noniv/abyssal-garden)（MIT） |
| `modelist` | 首頁模式清單：直列大字、選中列斜切色塊加底線、副字、上下鍵和 Enter、鍵帽、左下自由一格、模式多時可捲、可分組收合 | 自己寫 |
| `homepage` | 首頁版型：一份設定（可放 JSON）決定背景（可隨選到的模式換圖）、標題、標語、分組的模式清單、左下和角落；代號對到遊戲的動作；電腦、直拿、橫拿各自排好 | 自己寫 |
| `drivepad` | 手機開車面板：方向滑桿和油門、煞車踏板，踏板可滑著換，煞停後再按才倒車；出 `drive` 吃的油門、方向、手煞車 | 從鐵皮末日搬來，自己寫；手指由 `buttons` 的 `press` 跟 |
| `quality` | 太卡自動換輕一點的畫面，順了再換回來 | 自己寫 |
| `resolution` | 有餘裕就把畫得細一點，一晚到先退回去；跟畫質分級各管各的 | 自己寫 |
| `budget` | 做不完的工作分幾格做：每格限定幾毫秒，近的先做，不要的可以抽掉 | 自己寫 |
| `stats` + `server/stats.js` | 匿名統計：造訪、幾個人（瀏覽器裡的亂數裝置代號）、有玩、玩完、停留、回訪、來源、在哪一步離開（`steps`）、首頁停多久、測試流量分開 | 自己寫 |
| `room` + `server/room.js` | 連線房間：四碼房號、滿房、斷線自己接回原位、換房主、踢人、對時、限速 | 自己寫，跑在 Cloudflare Durable Objects |
| `server/gate.js` | 連線房間的總管：一天能用多少請求、同時幾間房，到了就不開房；加總匿名的每日用量 | 自己寫，跑在 Cloudflare Durable Objects |
| `follow` | 別的玩家在哪：兩邊各自照直線往前猜，猜錯才送一則，遠的 5 秒一則；畫面滑過去不跳 | 自己寫，只有數字 |
| `board` + `server/board.js` | 排行榜：每人留最好的一次，擋亂填、重送、快得不合理的時間；存檔續玩可帶著局號再交（`again`、`keep`、`resume`） | 自己寫，跑在 Cloudflare D1 |
| `boardview` | 排行榜畫面：填名字小視窗（記住上次的、可略過、手機鍵盤不擋）、名次和前幾名，一律純文字，顏色用 CSS 變數 | 自己寫 |
| `report` + `server/report.js` | 回報問題：玩家按了才送、給短編號；只存遊戲白名單留下的欄位，不存 IP、60 天後刪，每人和全站都有上限 | 自己寫，跑在 Cloudflare D1 |
| `scrub` | 回報裡的個資清掉：網址參數、座標、信箱、長數字；只留列出的欄位；頁面和伺服器同一份 | 自己寫，從鐵皮末日整理 |
| `weather` + `server/weather.js` | 真實的風、浪、氣溫、積雪：後端每格每小時問一次外面、全部玩家共用、每日有上限，岸邊自動往外海找；前端慢慢變，沒有即時資料就用遊戲的預設值 | 自己寫，資料來自 [Open-Meteo](https://open-meteo.com/)（CC BY 4.0，免費版限非商用） |
| `online` + `guard`（`server/guard.js`） | 省額度：後端每人每分鐘和每天總量的上限，滿了回「幾點再開」；遊戲收到就退成單機，到時間才再問；連不上時越等越久（說明在 [docs/quota.md](docs/quota.md)） | 自己寫，跑在 Cloudflare D1；付費的限速產品和 Rate Limiting binding 都沒有「每天總量」 |
| `save` | 存檔：設定、最佳成績、進度、裝置編號；瀏覽器擋住或滿了也不會壞 | 自己寫 |
| `startlog` | 記下開場走到哪一步：手機把頁面強制關掉也查得到，連續失敗就先用輕量畫面 | 自己寫 |
| `lossrecord` | 斷線前的紀錄：最後一分鐘的記憶體、做了什麼、錯誤；文字先清過，只留在這台裝置 | 自己寫，從鐵皮末日整理 |
| `device` | 開場前分出弱手機、中手機、電腦；只回分級和讀到的數字，每級用什麼由遊戲決定 | 自己寫 |
| `random` | 有種子的亂數：同一個種子，地圖和人群每台都一樣；抽籤、加權、洗牌 | 自己寫，mulberry32 算法 |
| `people` | 用編號生出不重複的台灣人：網格、骨架都是純陣列，資料在 meshmoor；可指定性別、年齡層，`outfit: "jacket"` 穿外套長袖，`sleeves: true` 只把短袖換長袖；`faceOf(編號)` 加 `reface(mesh, face, {neck, top, head, skin, hair})` 給任何做好的頭換一張臉（連續變形，接縫不會裂） | 自己寫，沒有現成套件做這個 |
| `motion` | 有骨頭的人怎麼動：站、走、跑照真的速度混合，腳踩住不滑、踩得到斜坡，肩膀和手比屁股晚一點，每人走法站姿不同；只吐數字，任何畫圖引擎都能用 | 自己寫；動作檔在 meshmoor |
| `actors` | 建在 `motion` 上：每格點名誰在場，離開再回來不滑步，太久沒點名就忘掉，倒地躺著再沉下去，舉手定住，告訴腳坡度 | 從鐵皮末日搬來 |
| `stills` | 只會畫靜止網格時用：讀動作檔取定格、在 CPU 上套骨頭、活人步改喪屍步 | 從鐵皮末日搬來 |
| `sit` | 人坐在座墊上、手握把手、手指握起來、腳踩踏板；座位尺寸由遊戲給 | 從鐵皮末日搬來 |
| `wear` | 貼在有骨架的人手腳上的東西（繃帶、傷口、臂章）：從骨頭往外找皮膚鋪一張小網格，每種身材、每個精細度都合身，骨頭權重跟皮膚一樣，用同一支著色器畫；只吐數字 | 自己寫；three.js 的 `DecalGeometry` 不帶骨頭權重，人一動就掉下來 |
| `drive` | 上車、駕駛、下車：找最近的車、撞到東西就停、下車找空位、第一人稱和後方鏡頭、鍵盤和拇指同一套；給 `spec.feel` 就有慣性、側滑、壓車、坡度、撞擊反彈，重機給 `feel.tilt` 就靠壓車轉彎，給 `spec.camera` 鏡頭會跟著甩和震；只算數字，任何畫圖引擎都能用 | 自己寫（完整物理引擎對手機太重，手感也難調） |
| `rail` | 列車在軌道上跑：路徑點給里程回位置和朝向，加速、煞車、倒車、端點停住或繞回起點，車身架在兩組轉向架上、可接多節；行駛聲的數字；不畫、不放聲音 | 用 train_sim 的原檔（MIT），外面包一層 |
| `bends` | 前方的路怎麼彎、多快過得去：把一段一段的中心線接起來，算下一個彎的方向、距離、建議時速，還有過彎輔助（自動減速、放手跟路）；不畫、不碰頁面 | 自己寫：現成的路線跟隨程式都綁地圖服務或物理引擎 |
| `route` | 沿著路找路和導航：路一塊一塊加進去，單行道不逆向、橋上橋下不互通；走到哪、還剩多遠、下一個轉角；只算數字 | 自己寫：現成的找路套件要先把路整理成它的圖，也不管圖磚接縫 |
| `course` | 沿一段路計時計分：倒數、進度、扣分表、跨線、結算；只算數字 | 自己寫：沒有找到不綁引擎的現成零件 |
| `engine` | 引擎聲的數字：油門、車速算出轉速、換檔、怠速和行駛循環的音量與速度；有檔車和速克達兩種；不放聲音、不碰物理 | 自己寫（現成的多半要自己的錄音切法和音訊框架） |
| `radio` | 電台節目表：`createRadio(歌單, 種子, {random: createRandom})`，`at(秒)` 回現在哪首、播到第幾秒，`skip` 跳掉抓不到的；每輪每首一次；`radioGain`、`readRadioChoice`、`nextRadioStop` 管音量和記住的選擇；歌自己用 `<audio>` 串流 | 自己寫，只有幾十行；現成的是播放器，不是一直走的節目表 |
| `unstuck` | 卡住脫困：`createStuck()`，每格 `stepStuck(...)` 回要不要提示，`findWayOut(位置, {isClear, isFree}, 比例)` 回不穿牆的最近空地或 `null` | 自己寫，只有幾十行；現成的尋路要先建整張導航網格 |
| `interact` | 附近能做什麼：`pickInteraction(可做的事, {x, z, yaw})` 回準心最近的那個，沒有就 `null` |
| `sight` | 鏡頭看得到角色：`getSightShare` 算樹叢、草、樹幹該變淡多少，`stepSight` 淡入淡出；`findSightLift` 給一個「這點是不是實心」的函式，回鏡頭要抬高、拉近、多往下看多少；只算數字，不綁畫圖引擎 | 自己寫，只有幾十行；現成的鏡頭控制套件綁 three.js 或整套引擎，`drive` 的 `getChaseCamera` 只會沿直線拉近 |
| `swim` | 浮潛的身體：走下水眼睛跟著降、踩不到底就漂著、低頭臉入水、按住潛下去、沒氣自己浮上來、走上岸；不穿海底；可選 `hold`（自由潛游：停在原深度、看哪裡游哪裡、不限時間）；只算數字 | 自己寫，只有幾十行；現成的角色控制器綁物理引擎或整套引擎 |
| `ragdoll` | 人被撞飛、摔車、倒地：從當下的姿勢鬆掉，照力道飛出、翻滾、貼著地面停下，再爬起來或躺著；膝蓋手肘不反折、不穿地；地面和牆由遊戲用函式給；只算數字，任何畫圖引擎都能用 | 自己寫（Rapier、cannon-es 要多載一整套引擎，關節限制和「絕不穿地」還是得自己補） |
| `loop` | 主迴圈：遊戲每步時間固定，每格畫一次；切背景不會暴衝 | 自己寫 |
| `pace` | 每秒跑幾格由遊戲說了算：手機鎖 30、選單和暫停更少，節拍穩；面板底下少畫；鎖住時 `quality` 還是判斷得出手機快慢 | 自己寫 |
| `caption` | 字幕、提示、警告：照字數停留、排隊、只說一次、暫停就停 | 自己寫 |
| `titlesign` | 招牌字：傳文字、顏色、大小，畫成 SVG（厚邊加兩道斜線），2～6 字自動排一或兩行；字的外框由遊戲打包時做好傳進來，沒傳就用網頁字型 | 自己寫 |
| `photo` | 拍照：`composePhoto(畫布, {layers, lines})` 存下剛畫好的那一格，角落放小字；`photoFile`、`savePhoto` 出檔、下載；`createFigure` 一個可以拖、兩指縮放、左右翻的圖層；`sceneTone` 量風景的光 | 自己寫 |
| `frontcam` | 開前鏡頭：開不了說得出原因；關閉、切到背景、離開頁面、被系統收走都會把鏡頭真的關掉 | 自己寫 |
| `cutout` | 把人從自己的背景裡即時切出來，全在裝置上；柔邊、不留白邊，跑不動自己降級；叫它之前什麼都不下載 | MediaPipe Selfie Segmentation（Apache-2.0，固定版本、逐檔驗證，不隨附） |
| `portrait` | 按快門那一張的人像去背：髮絲清楚、邊緣沒有房間的顏色；背景執行緒跑，超時、失敗、省流量、記憶體小都有說法 | MODNet（Apache-2.0）、ONNX Runtime Web（MIT），固定版本、逐檔驗證，不隨附 |
| `phoneturn` | 轉手機畫面跟著轉：陀螺儀算出左右、上下各轉多少，已平滑 | 自己寫 |
| `dash` | 角落的儀表板：上緣或下緣、一行可以當按鈕並標按鍵、位置、避開瀏海、手機橫拿自動排成一列、值沒變就不動畫面；有哪幾行、長什麼樣由遊戲決定 | 自己寫 |
| `share` | 分享和複製：手機開分享選單，電腦複製，舊瀏覽器也行 | 自己寫 |
| `stream` | 先進場、再變漂亮：開場只等小圖，大圖和模型照重要順序在背景換上，抓不到就留著小的 | 自己寫，給 three.js |
| `warmup` | 開場先把貼圖和材質準備好，中途出現新東西不會頓 | 自己寫，給 three.js（`WebGPURenderer` 用它的 `compileAsync`） |
| `sendless` | 沒變的資料不重送顯示卡 | 自己寫，給 three.js 的 `WebGPURenderer`（改它內部的函式，對不上就不動） |
| `behind` | 分頁在背景一段時間後，把送得回來的貼圖從顯示卡拿掉，切回來第一格自動再送；不重載 | 自己寫，給 three.js 的 `WebGPURenderer`（讀它內部的清單，對不上就不動） |
| `keepshaders` | 編過的著色器留著；沒編好的晚幾格出現，不卡住整個畫面；好幾種新東西分幾格出現 | 自己寫，同上 |
| `pictures` | 圖片在旁邊的執行緒開、縮、讀像素；做不到就在頁面做或回 `null` | 自己寫 |
| `timing` | 效能紀錄：最慢的幾格在做什麼，玩家一鍵複製 | 自己寫 |

## 說明書

用法、用現成還是自己寫、已經踩過的坑，照 [PARTS.md](PARTS.md#src-目錄) 的分類分冊：

| 分冊 | 零件 |
|---|---|
| [操作、版面、主迴圈](docs/control.md) | `screen` `input` `buttons` `pause` `loop` `pace` `menu` `drivepad` `modelist` `spots` `sideways` `homepage` `interact` |
| [存檔、亂數、線上數字、裝置](docs/data.md) | `save` `random` `config` `settings` `startlog` `device` `lossrecord` |
| [人、動作、載具、人群](docs/people.md) | `people` `motion` `actors` `stills` `sit` `wear` `ragdoll` `drive` `crowd` `horde` `swim` `unstuck` `rail` `bodylight` `bends` `route` `course` |
| [地、草、林、水、成批的東西](docs/land.md) | `ground` `grass` `forest` `grime` `concrete` `water` `batch` `shoal` `underwaterview` `cables` `imprint` |
| [模型的表面](docs/surface.md) | `detail` |
| [會起伏的海、拍岸的浪、撞上硬東西的水花](docs/sea.md) | `seawaves` `surf` `seaspray` |
| [天光、室內燈、雨、煙塵、天氣狀態](docs/sky.md) | `light` `outdoor` `indoor` `bakedlight` `rain` `particles` `weatherstate` |
| [聲音、鏡頭、字幕、儀表](docs/av.md) | `sound` `soundlist` `engine` `radio` `lens` `sight` `caption` `dash` `titlesign` `underwater` `frontcam` `cutout` `portrait` `photo` `phoneturn` |
| [畫質、預熱、載入](docs/perf.md) | `quality` `resolution` `budget` `warmup` `timing` `stream` `pictures` `sendless` `keepshaders` `loading` `models` `assets` `enter` `behind` |
| [房間、排行、統計、分享、斷線退單機](docs/net.md) | `room` `follow` `board` `boardview` `stats` `share` `report` `online` `scrub` `weather` |
| [工具與檢查](docs/tools.md) | 手指測試 `tools/fingers.mjs`、線上載入 `loader.js`、共用的 PR 檢查 |

伺服器免費額度另看 [docs/quota.md](docs/quota.md)。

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

</details>

## 授權

MIT，見 `LICENSE`。內含的 nipplejs 也是 MIT，見 `NOTICE`。`underwater` 移植自 abyssal-garden（MIT，Copyright (c) 2026 Maksymilian Dendura），全文在 `NOTICE`。`rail` 直接用 [train_sim](https://github.com/pondahai/train_sim) 的原檔（MIT，Copyright (c) 2025-2026 彭大海，放在 `vendor/train_sim/`），謝謝作者；只用程式，沒收他的素材。**`concrete` 的近景層不是 MIT**：`src/world/land/concrete/` 的 `close.js`、`closeup.js`、`soil.js`、`gravel.js`、`field.js`、`lumps.js`、`plates.js`、`slabs.js`、`paving.js`、`sand.js`、`woodland.js`、`asphalt.js`、`grit.js` 改寫自 [GroundsJS](https://github.com/maxliebscher/GroundsJS)（Apache-2.0，Copyright 2026 Max Liebscher），`dist/concrete.js` 含它們；聲明在 `NOTICE`，全文在 `vendor/groundsjs.LICENSE`，複製到遊戲時 `vendor.mjs` 一起帶。打包用的 [acorn](https://github.com/acornjs/acorn)（MIT，`vendor/acorn.LICENSE`）不會進 `dist/`。
