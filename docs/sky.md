# 天光、室內燈、預烤光照、雨、煙塵、天氣狀態（`src/world/sky/`）

零件：`light` `outdoor` `indoor` `bakedlight` `rain` `particles` `weatherstate`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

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

## 室內燈光（`indoor`）

範例和模型庫、批次寫在同一段：[perf.md 的「模型、批次、室內燈光」](perf.md#模型批次室內燈光)。

## 室內金屬和地板的倒影（`indoor`，WebGPU）

拉絲不鏽鋼牆有拉長、霧霧的倒影和使用痕跡，地板有淡淡倒影，不每格重畫房間。房間從一個點**只拍一次**，存成小張立方圖；每個像素從自己的位置往房間的牆上找，所以燈、門的倒影在對的地方。要 three.js r183 以上（r183、r186、r188 跑過）、`WebGPURenderer`，含它的 WebGL 2。窗玻璃、車漆不在這裡。

```js
const probe = createRoomProbe(THREE, renderer, { min: [-2.2, 0, -4.5], max: [2.2, 2.8, 4.5], size: 手機 ? 128 : 256 });   // 房間的兩個角，公尺，牆要對齊座標軸
const picture = createWearPicture(THREE, { size: 手機 ? 256 : 512 });                                                       // 刮痕、手印、微凹：整款遊戲一張，載入時現算
probe.capture(scene, { instead: [[steelWall, greyMaterial], [mirror, null]] });                                              // 場景擺好後叫一次；會倒映的東西要換掉或藏起來
const { brushedSteel, floorSheen } = indoorReflectNodes(TSL), quality = 手機 ? 'low' : 'high';
Object.assign(steel, brushedSteel({ probe, picture, grain: 'level' }, { quality, lights: 0 }));                             // steel、floor：MeshStandardNodeMaterial
Object.assign(floor, floorSheen({ probe, picture, gloss: 1 }, { quality }));                                                // 只加倒影，地板原本的樣子不動
```

- **不開等於原樣**：`quality: 'off'`、`strength: 0`、沒有 `probe` 都回 `{}`，著色器逐字相同。three.js 做不到時 `createRoomProbe` 提醒並回 `null`。
- **`grain`**：拉絲的方向。`'level'` 橫的（倒影上下拉長）、`'up'` 直的（左右拉長，電梯門常見），或自己給方向。
- **`lights`**：真的燈照在鋼上多亮。燈已經拍進房間就給 0，不然同一盞燈出現兩次；手電筒、槍火要照得到就留著。
- **`place`**：會動的（電梯門）、圓的（柱子）要自己給 `vec2` 公尺座標，不然刮痕會在表面上滑。
- **接別的零件**：`color` 可以乘 `grime` 的 `wallGrime`，也可以乘板縫；地板的 `gloss` 給磚縫 0、髒的地方小一點。
- **數字**都在 `INDOOR_REFLECT`，用名字蓋過，除了 `quality`、`taps` 都可以是節點，執行中能調：`haze` 霧、`spread` 拉多長、`wear`（再乘 `scratch` `smear` `dent`）磨損、`foot` 牆腳和 `hand` 手摸得到的高度多一點、地板 `facing`／`grazing` 正看和斜看各反射多少。
- 只想自己查一次房間：`roomLook(probe, { position, direction, cone })`。
- **限制**：倒影是拍的那一刻，走動的人不會出現；門開了、燈換了再叫一次 `capture`。一間房一個 `probe`，長走廊分幾個。房間中間的家具會被當成貼在牆上，糊糊的看不出來，調得很清楚就會看出來。

### 成本

- 不多畫東西；`capture` 那一次把場景畫六遍。顯示記憶體：立方圖 128 約 1 MB、256 約 4.2 MB，磨損圖 512 約 1.4 MB、256 約 .35 MB。示範場景兩樣一起準備約 .2 秒（這台機器）。
- 每像素讀圖：鋼 `high` 9 次、`low` 5 次；地板 4 次、2 次。
- 每格毫秒（**軟體繪圖，只能互相比；真手機、真顯示卡未實測**），關／`high`／`low`：

| | 走廊 | 鋼牆占大半畫面 |
|---|---|---|
| WebGL 2 1000×600 | 55／99／85 | 53／133／97 |
| WebGL 2 390×844 | 35／55／50 | 32／68／51 |
| WebGL 2 844×390 | 33／65／47 | 35／82／63 |
| WebGPU 1000×600 | 201／388／293 | 178／527／356 |
| WebGPU 390×844 | 112／200／155 | 98／266／187 |
| WebGPU 844×390 | 108／212／160 | 106／291／201 |

同機位，左關右開（「關」是原本的 `roomReflection`）：![室內倒影](../demo/indoor-reflect-compare.jpg) 手機直拿、橫拿（`low`）：![手機](../demo/indoor-reflect-phone.jpg) 示範頁 `demo/indoor-reflect.html`。

## 反射依材質自動調整（`indoor` 的 `pbrReflect`，WebGPU）

任何 `MeshStandardNodeMaterial`／`MeshPhysicalNodeMaterial` 照自己的粗糙度、金屬度、顏色（含貼圖和法線貼圖）決定反光多清楚、多強，不用逐個調：磁磚亮、縫和髒污霧，非金屬正看淡、斜看強，金屬反得多且帶自己的顏色。房間一樣用 `createRoomProbe` 拍一次。

```js
const probe = createRoomProbe(THREE, renderer, { min, max, size: 手機 ? 128 : 256 });
probe.capture(scene);                                                                    // 先拍，再裝上反射；重拍時會反射的東西要放進 instead
const { pbrReflect } = indoorReflectNodes(TSL);
for (const m of materials) Object.assign(m, pbrReflect({ probe }, { ambient: .6 }));      // 沒有別的要設
```

- 回 `{ emissiveNode, envNode }`。`envNode` 是黑的：房間取代 `scene.environment`。非金屬原本靠 `scene.environment` 打的底光會跟著沒有，用 `ambient`（預設 0）讓房間補回來；場景的光已經烤好、本來就沒有 `environment` 的維持 0。
- 材質自己的 `emissive`、`emissiveMap` 照舊；要換成別的給 `emissive`。法線要自己給就傳 `normal`（世界座標）。
- `strength`、`tint`、`ambient` 在 `INDOOR_REFLECT.pbr`。`quality: 'off'`、`strength: 0`、沒有 `probe` 回 `{}`，著色器逐字相同。`'high'`、`'low'` 畫面一樣。
- **限制**：即時燈自己的亮點照舊，燈已經拍進房間又是亮面時會出現兩次；不看 `aoMap`、清漆層；`scene.environmentRotation` 有轉的話反射會跟著轉；透明玻璃不在內。倒影的限制同上一節。

### 成本

- 每像素讀圖：反射 2 次（模糊的兩層各一次，同一張圖），另加 three.js 金屬原本就有的；`ambient` 不是 0 再加 2 次。
- `capture` 後第一次畫會做一份模糊好的圖：`size` 128 約 1.5 MB、256 約 6 MB（估算，非實測）。
- 每格毫秒（示範場景、`ambient` .6，**軟體繪圖，只能互相比；真手機、真顯示卡未實測**），關／開：

| | 1000×600 | 390×844 | 844×390 |
|---|---|---|---|
| WebGL 2 | 158／178 | 97／110 | 92／110 |
| WebGPU | 364／487 | 229／282 | 219／273 |

WebGL 2 同機位，左關右開（「關」是原本的 `roomReflection`）：![反射依材質](../demo/pbr-reflect-compare.jpg) 手機直拿、橫拿：![手機](../demo/pbr-reflect-phone.jpg) 示範頁 `demo/pbr-reflect.html`（上排非金屬、下排金屬，左到右越來越粗糙；地板是粗糙度貼圖）。

## 預烤光照（`bakedlight`，WebGPU）

不會動的場景，影子和牆面互相反光先算好存成貼圖，遊戲裡只讀圖：不加即時燈、不多畫一次。要 three.js r188 以上、`WebGPURenderer`（含 WebGL 2 後備）；更舊的會提醒，畫面照舊。

```js
const room = (await loader.loadAsync(網址 + 'light_room.glb')).scene, data = Partmoor.bakedLightData(room);      // 烘焙工具寫在 glb 裡的：有哪幾組光、圖檔名、倍率
const textures = await Partmoor.loadBakedLight(THREE, data, { url: f => 網址 + f });                            // sets: ['day'] 只拿一組
const baked = Partmoor.createBakedLight(THREE, TSL, { data, textures, lights: [] });
baked.apply(room);                                                                                              // 有烤過的網格才會換；材質是複製的
baked.set({ day: .1, night: { weight: 1, tint: [1, .9, .8] } });                                                // 每格叫都行，只改數字；沒寫到的照舊
```

- **圖怎麼來**：meshmoor 的 `tools/light_bake.py`，吃一個 glb 和一份燈光設定，寫出帶第二組 UV 的 glb 和每組光一張 webp。設定、單位、坑在那邊的 `docs/light-bake.md`。組數、名字不限（`day`、`night` 只是例子，也可以「主燈」「緊急燈」）。
- **日夜是相加，不是二選一**：每組光各有 `weight` 和 `tint`。傍晚就是天光剩一點、調暖，燈同時亮。要淡入淡出就每格給新的 `weight`。`weight` 0 的那張不讀。
- **`lights`**：場景原本的燈還照不照到烤過的東西。`[]` 都不照（太陽、天光已經在圖裡，再照一次會太亮；也省掉那些燈的成本）；`[手電筒]` 只有它照；不給就是全部照舊。會動的人和東西沒有烤，照舊吃即時燈。
- **接 `outdoor`**：烤過的用 `lights: []`，就不吃它的太陽和 `fill`；天空、霧、色調照常。**接 `indoor`**：`createLampLight` 乘進頂點顏色的不要再用在同一件；`roomReflection` 給金屬反光可以用，但它也會把整體打亮一點，`environmentIntensity` 調低。
- 單位跟 three.js 的燈一樣（照度），所以 `power`、`tint`、曝光可以跟即時燈對著調。`floor` 是再暗也有的底光。
- 自己的材質：`material.lightMapNode = baked.node`，網格要有 `userData.bakedRect`（`Vector4`）。`baked.remove(room)` 換回原本的材質，`baked.dispose()` 連圖一起放掉。
- 只有 `WebGLRenderer` 的遊戲不用這個零件：把其中一張放進材質的 `lightMap`（`channel = 1`、`flipY = false`、sRGB、不要縮圖），`lightMapIntensity` 填那組的 `scale`；只能用一組，而且那張 glb 的網格不能重複使用。
- **做不到**：移動的東西不會在烤過的地上留影子；會動的東西不吃烤出來的光；鏡面反光不在圖裡（要反光的金屬、地板另外接 `indoor` 的 `indoorReflectNodes`，先接好再 `apply`）。

### 成本

示範房間 4.8×4 公尺，4,868 個三角形、8 次繪製，每公尺 26 格：

| | 下載 | 顯示記憶體 |
|---|---|---|
| 日 512×512 | 59 KB | 1 MB |
| 夜 512×512 | 64 KB | 1 MB |
| 第二組 UV | 示範房間約多 29 KB | 同左 |

每格毫秒（**軟體繪圖，只能互相比；真手機、真顯示卡未實測**。WebGL 2 的數字一階約 17 毫秒，差一階以內當作一樣）：

| | 四盞即時燈，沒有影子 | 預烤，一組 | 預烤，兩組同時 | 四盞即時燈，有影子 |
|---|---|---|---|---|
| WebGPU 1000×600 | 263 | 97 | 111 | 503 |
| WebGPU 390×844 | 114 | 45 | 52 | 241 |
| WebGPU 844×390 | 133 | 56 | 60 | 272 |
| WebGL 2 1000×600 | 64 | 50 | 50 | 167 |
| WebGL 2 390×844 | 33 | 33 | 33 | 83 |
| WebGL 2 844×390 | 33 | 33 | 33 | 100 |

同機位，左：一般即時燈、沒有影子，右：預烤；上：白天，下：晚上：![預烤光照](../demo/bakedlight-compare.jpg) 單張：[關](../demo/bakedlight-without.jpg)、[開](../demo/bakedlight-with.jpg)。手機直拿、橫拿：![手機](../demo/bakedlight-phone.jpg) 示範頁 `demo/bakedlight.html`，天光和燈各有一條拉桿。

## 煙塵、雨

```js
const air = Partmoor.createParticles(THREE, { wind: [1, 0] }); scene.add(air.object);
air.burst('dust', { x, y, z, count: 30, radius: 1 }); air.update(dt, camera);         // dust smoke spray sparks，或自己給一組數字
const rain = Partmoor.createRain(THREE); rain.update(dt, camera, { amount: .6, wind: [1.5, 0] });
```

`WebGPURenderer` 的雨（WebGPU 和它的 WebGL 2 備援，three.js r180 以上），`update` 一樣，還是一次繪製：

```js
const rain = Partmoor.createRain(THREE, { TSL });      // THREE 是 three/webgpu，TSL 是 three/tsl；不給 TSL 就是原本 WebGLRenderer 的版本
scene.add(rain.object); rain.update(dt, camera, { amount: .6, wind: [1.5, 0], inside });
rain.uniforms.uColor.value.setRGB(...light.moment.horizon).multiplyScalar(1.7);   // 可選：跟著天色，夜裡雨才不會發亮；uAlpha 也能改
```

- `amount` 0 或 `inside` 時不畫（0 次繪製）。第一次下雨才編著色器，會頓就在開場用 `warmup`，或開 `keepshaders`。
- 位置從鏡頭算起，鏡頭在地圖原點外一萬公里也不抖；反轉深度（`reversedDepthBuffer`）照樣被牆擋住。
- 展示頁 `demo/rain.html`：雨、雲、霧、濕地吃同一份 `weatherstate`，可切夜裡和屋內。

## 一份天氣（`weatherstate`）

```js
const weather = Partmoor.createWeatherState({ weather: 'clear', seed: 7, onLightning: e => thunder(e) }), s = weather.state;   // 開場的天氣算已經持續很久：下雨開場，地就是濕的
air.wind = s.wind;                                     // 同一對數字，接一次就好
// 每格
weather.update(dt, camera.position);                   // 觀察點只用在閃電落在哪
rain.update(dt, camera, { amount: s.rain, wind: s.wind, inside });
light.apply({ toSun, toMoon, ground, clouds: s.clouds, mist: s.mist });   // outdoor
material.wetness.value = s.wetness;                    // 濕地怎麼畫由材質決定
weather.set('rain');                                   // 之後才換：clear fair cloudy fog drizzle rain storm snow，或只給要改的數字 { rain: .3 }
```

- **單位和範圍**：`clouds` `rain` `snow` `thunder` `wetness` `snowCover` 是 0 到 1；`mist` 是平常霧的幾倍（1 = 平常，跟 `outdoor` 一樣）；`windSpeed`、`gust` m/s；`temperature` °C；`snowDepth` m；`snowfall` 公分／小時。
- **風向**：`windFrom` 是風「從哪來」，正北 0 度、順時針，跟 `weather` 一樣。輸出的 `wind`（`[x, z]`，m/s，含陣風）是空氣「往哪走」，直接給 `rain`、`particles`。北是 `-Z`（同 `sunDirection`）；地圖的北在 `+X` 就給 `north: 90`。單獨換算用 `windVector(風速, 從哪來, north)`。
- **換天氣**：`easeSeconds`（12 秒）走三分之二，雨、雪、雷比雲晚一點。`{ now: true }` 立刻換（載入畫面後面用），地的乾濕和積雪不跟著跳。
- **乾濕**：`surfaces` 每種表面各有 `wets`、`dries` 秒數（`state.wet.ground`、`.cloth`、`.leaves`；`wetness` 就是 `ground`），陰天乾得慢，最多 2.5 倍久。小雨只會半濕（`soakedBy`）。只要這一塊：`wet = stepWetness(wet, dt, { rain, clouds })`；積雪同理 `stepSnowCover`。
- **積雪由別處決定**（地圖、真實資料）：`weather.update(dt, { x, z, snowCover })`，給了就照用、不重算；不給就從那個值接著走。
- **真實天氣**：`weather.set(real.step(dt))` 每格給也行，`real` 是 `createWeather()`；認得 `windSpeed` `gust` `windFrom` `temperature` `snowDepth` `snowfall`，其他名字和沒有值的略過。有給 `snowDepth` 就由它決定積雪。那份資料沒有雨和雲，要另外給。
- **閃電**：`onLightning({ id, time, x, z, strength })` 一道只叫一次，同一道在每台裝置的 `id` 一樣；也能自己看 `state.lightning.id` 變了沒。`lightningEvery` 是 `thunder` 為 1 時平均隔幾秒。離開頁面很久再回來不會補放一堆雷。閃光多亮、雷聲由遊戲做（`sound` 給 `x`、`z` 就會照距離晚到）。
- **多人**：同一個 `seed`，用共用時鐘 `weather.updateTo(秒)`，換天氣給 `weather.set('storm', { at: 共用時間 })` 並提早一點送到，兩邊就一模一樣。中途加入的人拿房主的 `weather.save()` 去 `load()`。
- 存檔：`save()` 是純數字，可以放 JSON；`load()` 看不懂就回 `false`、不動原本的。
- 展示頁 `demo/weatherstate.html`：同一份狀態推動雨、煙塵、雲、地濕、雪。

## 戶外光照（WebGPU）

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
- **每一級畫質、手機都要同一個顏色就開 `bounceAlways`**（可選）：`createOutdoorLight(THREE, TSL, { sun, bounceAlways: true })`。平常是陰天光時，整片地面都算「不是太陽直射」，`bounce` 會把它變亮變暖；沒跑這一步的畫面（弱的畫質、手機直接畫、影子圖還沒好）就偏暗偏藍。開了以後，`finish` 沒跑 `bounce` 時由材質自己乘上同一個顏色，跑了就不乘，不會乘兩次。沒有往四周看，所以影子邊緣的漸層只有跑 `bounce` 才有；陰天光時影子裡也給大半（`shade`），不然每棵樹下都是一塊藍色硬邊。不多畫一次、不多取樣；不給就跟以前一樣。數字可以自己給：`bounceAlways: { strength: 1, fade: [180, 320], wall, away, shade: [晴, 陰], clouds: [.86, .96] }`，改過 `contact` 的 `bounce`、`fade` 就給一樣的。`clouds` 是雲多到哪裡開始收、哪裡收完，跑不跑 `bounce` 都照它，天氣變的時候顏色不會跳。不走 `airNode` 的材質（`fog: false` 的霧片）自己把顏色乘上 `light.uniforms.bounced`；`finish` 跑 `bounce` 時它是 1。
- 手機可選 `light.finish({ ..., contact: { quality: 'mobile' } })`：GTAO 保持半解析度及原本的樣本、半徑和強度，只把接觸陰影的 16 點深度感知重建改成 4 點（不影響反彈光、光束或預設模式）。較窄的濾波有機會看見更多取樣噪聲，請依裝置選用。
- 可選 `createOutdoorLight(THREE, TSL, { sun, naturalStars: true })`：以固定方向、錯落的圓點呈現星空，亮度有層次，次像素星點會自動減弱，沿用 `stars` 強度及日夜／雲量淡出。預設仍為原始星空；只有天空節點變更，無額外繪製、貼圖或通道。
- 可選 `createOutdoorLight(THREE, TSL, { sun, cloudLayer: true })`：原本的 `clouds`（0 晴至 1 陰）同時控制可見雲層，雲緣隨太陽方向受光、地平線淡出，夜裡不會變成白雲。也可給 `cloudLayer: { scale: 0.24, strength: 0.8 }`（正數 scale 控制雲團大小，0–1 strength 控制混合，0 不建貼圖）。預設關閉，不動既有光照、霧、反射或地面影子；不是體積雲，也不投雲影。只在天空多取樣一張 256×256 R8 貼圖兩次，無新繪製步驟；卸下此光照零件後呼叫 `light.cloudLayerTexture?.dispose()`。
- 只要數字不要畫面：`outdoorMoment(太陽高度, { clouds, mist })`，不用 three.js。

**陰天更白更亮**（可選）：`clouds` 本身只把陽光散到整片天。想要發白的陰天，給 `overcast`（`createOutdoorLight` 的參數，也能每格給 `light.apply({ …, overcast, rain })`；只算數字的 `outdoorMoment` 也收）：

```js
const overcast = { clouds: .85, sky: 1.8, grey: .7, rainSky: .75 };   // 例子；數字是遊戲自己的
light.apply({ toSun, ground, clouds, rain, overcast });
```

`clouds` 雲量到多少算全套（少的照比例）、`sky` 天有多亮（頭頂和天邊一起乘）、`grey` 天空去掉幾成顏色、`fill` 陰影裡另外補的光乘多少、`exposure` 曝光乘多少、`rainSky` 下最大雨（`rain` 1）時 `sky` 改用多少（不給同 `sky`）、`day` 太陽幾度開始出現到全有（`[-6, 4]`，再低就是原本的夜晚）。地面反上來的光不變。`OVERCAST_DEFAULTS` 的數字什麼都不改；不給 `overcast` 跟以前一樣。

**山一層比一層淡、遠山又不消失**（可選）：`createOutdoorLight(THREE, TSL, { sun, layered: true })`，每格把 `light.uniforms.reach.value` 設成公尺數（0 = 跟平常一樣）。霧照 `air` 的速度變濃，過了 `reach` 就幾乎不再加；例：`air` 1/4000、`reach` 2500，1 公里外剩八成、2.5 公里剩七成、十幾公里外還有五成多。不給 `layered` 著色器一字不變。

## 用現成還是自己寫（2027-01）

- **天氣狀態自己寫**，想法來自 [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS)（MIT）：表面各自的乾濕、天氣種類表。不整包用：天空、體積雲、聲音跟 `outdoor`、`sound` 重複；它的乾濕跟每格時間長短有關，閃電落在每個觀察者四周，多人對不上；風向是「往哪去」。

- **預烤光照自己寫薄薄一層**：讀圖和混進材質用 three.js 自己的 `lightMapNode`；它內建的 `lightMap` 一個材質只能有一張圖、一個強度，日夜不能相加，同一個網格放好幾份也不能各讀各的位置。烘焙不用 Blender 或網頁上的烘焙套件：要能在命令列跑、每次結果一樣、單位跟 three.js 對得上。
- **室內倒影擴充 `indoor`，不另開零件**：`roomReflection` 是假房間，倒影對不到真的燈和門；`grime` 是乘上去的顏色，直接接進來；`concrete`、`detail` 不含反射。three.js 的 `ReflectorNode` 每格重畫場景，`anisotropy` 材質只拉長燈的亮點、不看房間真正的位置，所以倒影自己寫。

## 已經踩過的坑

- 預烤的圖在反鋸齒的邊緣冒亮點：邊上的像素會讀到三角形外面一點點，那裡是圖上另一塊。第二組 UV 用 centroid 取值（`test/bakedlight.mjs` 的 `sparkle`；拿掉會紅）。也因此不能有縮小的圖（mipmap）。
- 烤過的材質如果還吃即時的太陽，同一道光會算兩次：給 `lights`。
- TSL 的 `select` 給三個分量的條件，three.js r183 會三個一起決定，倒影跑到別面牆：改用 `step` 加 `mix`（`indoor`）。
- 立方圖自己的縮小層當模糊用，很粗糙的表面還看得出燈的形狀（最粗只到每面 4×4）：依材質的反射用 `pmremTexture`，重拍後要設 `needsPMREMUpdate`（`indoor`）。
- three.js r183 的 TSL 沒有匯出 `specularColorBlended`：自己用 `specularColor`、`diffuseColor`、`metalness` 混（`indoor`）。
- three.js r183 的 `CubeCamera.update` 把模糊的幾層留到最後一面才做，結果沒有做出來：自己畫六面（`indoor`）。

- 雨的顏色在 `WebGPURenderer` 會跟整個畫面一起過曝光和色調：白天剛好的灰，夜裡會發亮，所以 `uniforms.uColor` 要跟著天色調暗（`rain`）。
- 乾濕、閃電每格照 `dt` 算，60 和 120 Hz 結果就不同，閃電更是每台都不一樣：`weatherstate` 固定每 0.25 秒算一步，畫面在兩步之間取值。
- 風向「從哪來」和「往哪去」差 180 度：對外一律「從哪來」，只有 `wind` 這對數字是往哪走；四個方位有測試釘住。
- 照比例慢慢靠近目標，永遠到不了 0，雨停了還留幾滴、多畫一次：差不到 0.005 就當作到了。

- 陰影蓋整張地圖會糊成一團，跟著鏡頭走又會閃：只平移、對齊陰影格，邊界漸淡。
- 亮度倍率每格一直乘上去，畫面越來越亮：要在遊戲設完當格的燈光之後才乘。
- 煙塵用「點」畫，中心一出畫面整團消失：`particles` 改用面。
- 星空看起來像白色方形像素：選用 `naturalStars`，星點有圓形漸層、錯落位置及亮度分布；預設及其他光照不變。
- 夜間全畫面曝光拉高，星空也洗白：選用 `nightFill` 只補物體的陰影光，白天與預設模式維持原樣。
- 材質不透明時 alpha 沒人用，可以拿來帶「這個顏色有幾成是環境光」，後面的接觸陰影才不會把曬到太陽的地方也弄髒；直接畫到畫布時要寫回 1，不然網頁底色會透上來（`outdoor`）。
- 只有好畫質才跑的一步如果會改整個畫面的底色，就不是「細節」：自動降畫質、手機、影子圖還沒好時，同一塊地會變另一種顏色（`bounce`，同一片水泥藍／紅比 0.96 變 1.08）。要嘛每一級都做，要嘛讓它只改局部（`outdoor` 的 `bounceAlways`，tin-apocalypse#1411）。
- 天空的細節不要掛進 `skyAt`：地面霧與每個受光材質也會呼叫它，雲層只在 `skyNode` 繪製，手機才不必每個像素都多取樣（`outdoor`）。
- WebGPURenderer 的普通材質，自己加的 `uniform` 改了值也不會更新（它只看材質自己的屬性）：每一幀會變的要 `.setGroup(renderGroup)`，也省掉每個物件各傳一次（`outdoor`）。
- 「陰天更白」只改天、補光、曝光，要在地面反光算完之後做：提早改，陰天的地面也跟著變亮，跟原本遊戲自己做的不一樣（`outdoor` 的 `overcast`，tin-apocalypse#524）。
