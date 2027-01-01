# 天光、室內燈、雨、煙塵（`src/world/sky/`）

零件：`light` `outdoor` `indoor` `rain` `particles`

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

## 煙塵、雨

```js
const air = Partmoor.createParticles(THREE, { wind: [1, 0] }); scene.add(air.object);
air.burst('dust', { x, y, z, count: 30, radius: 1 }); air.update(dt, camera);         // dust smoke spray sparks，或自己給一組數字
const rain = Partmoor.createRain(THREE); rain.update(dt, camera, { amount: .6, wind: [1.5, 0] });
```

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
- 手機可選 `light.finish({ ..., contact: { quality: 'mobile' } })`：GTAO 保持半解析度及原本的樣本、半徑和強度，只把接觸陰影的 16 點深度感知重建改成 4 點（不影響反彈光、光束或預設模式）。較窄的濾波有機會看見更多取樣噪聲，請依裝置選用。
- 可選 `createOutdoorLight(THREE, TSL, { sun, naturalStars: true })`：以固定方向、錯落的圓點呈現星空，亮度有層次，次像素星點會自動減弱，沿用 `stars` 強度及日夜／雲量淡出。預設仍為原始星空；只有天空節點變更，無額外繪製、貼圖或通道。
- 可選 `createOutdoorLight(THREE, TSL, { sun, cloudLayer: true })`：原本的 `clouds`（0 晴至 1 陰）同時控制可見雲層，雲緣隨太陽方向受光、地平線淡出，夜裡不會變成白雲。也可給 `cloudLayer: { scale: 0.24, strength: 0.8 }`（正數 scale 控制雲團大小，0–1 strength 控制混合，0 不建貼圖）。預設關閉，不動既有光照、霧、反射或地面影子；不是體積雲，也不投雲影。只在天空多取樣一張 256×256 R8 貼圖兩次，無新繪製步驟；卸下此光照零件後呼叫 `light.cloudLayerTexture?.dispose()`。
- 只要數字不要畫面：`outdoorMoment(太陽高度, { clouds, mist })`，不用 three.js。

**山一層比一層淡、遠山又不消失**（可選）：`createOutdoorLight(THREE, TSL, { sun, layered: true })`，每格把 `light.uniforms.reach.value` 設成公尺數（0 = 跟平常一樣）。霧照 `air` 的速度變濃，過了 `reach` 就幾乎不再加；例：`air` 1/4000、`reach` 2500，1 公里外剩八成、2.5 公里剩七成、十幾公里外還有五成多。不給 `layered` 著色器一字不變。

## 已經踩過的坑

- 陰影蓋整張地圖會糊成一團，跟著鏡頭走又會閃：只平移、對齊陰影格，邊界漸淡。
- 亮度倍率每格一直乘上去，畫面越來越亮：要在遊戲設完當格的燈光之後才乘。
- 煙塵用「點」畫，中心一出畫面整團消失：`particles` 改用面。
- 星空看起來像白色方形像素：選用 `naturalStars`，星點有圓形漸層、錯落位置及亮度分布；預設及其他光照不變。
- 夜間全畫面曝光拉高，星空也洗白：選用 `nightFill` 只補物體的陰影光，白天與預設模式維持原樣。
- 材質不透明時 alpha 沒人用，可以拿來帶「這個顏色有幾成是環境光」，後面的接觸陰影才不會把曬到太陽的地方也弄髒；直接畫到畫布時要寫回 1，不然網頁底色會透上來（`outdoor`）。
- 天空的細節不要掛進 `skyAt`：地面霧與每個受光材質也會呼叫它，雲層只在 `skyNode` 繪製，手機才不必每個像素都多取樣（`outdoor`）。
- WebGPURenderer 的普通材質，自己加的 `uniform` 改了值也不會更新（它只看材質自己的屬性）：每一幀會變的要 `.setGroup(renderGroup)`，也省掉每個物件各傳一次（`outdoor`）。
