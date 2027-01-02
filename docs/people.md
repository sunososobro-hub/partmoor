# 人、動作、載具、人群（`src/people/`）

零件：`people` `motion` `actors` `stills` `sit` `wear` `ragdoll` `drive` `crowd` `horde` `swim` `unstuck` `bodylight` `rail` `bends` `route` `course`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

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

騎士被甩出去以後，車自己倒下、滑一段（機車、重機同一個函式）：

```js
const fallen = { share: 0, vx, vz };                          // 倒了幾成、還在滑的速度（公尺每秒，世界的 x、z）
stepFallen(state, fallen, seconds, scale, canLie);            // canLie(x, z)：牆、樹、水、離路太遠就回 false，車停在它前面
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

重機（大型機車）用 `tilt` 代替 `bank`：先壓車、車才轉，速度越快左右翻越慢；太快就往外推；開油門會自己立起來；邊煞邊轉抓地變少。走路速度才靠龍頭。

```js
const moto = { ...spec, maxSpeed: 33, grip: 9.5, turnRadius: 3.4, steerRate: 2.5,   // steerRate、steerBack：按住、放開方向鍵多快，鍵盤也有漸進
  feel: { ...feel, roll: undefined, slip: .06, tilt: .785, tiltRate: 3.2, tiltHeavy: 30, rise: .2, circle: .5, steerBack: 4, dive: .09, lift: .07 },
  camera: { wide: 24, look: .3, rush: .007 } };                                   // rush：高速的細震，在 camera.x、camera.y
```

- 角度一樣在 `state.lean`；視線先看向彎內用 `camera.look`，地平線要斜多少由遊戲決定。
- 出了路面抓地變差：遊戲傳 `{ ...moto, grip: moto.grip * .6 }` 進 `stepDrive`。
- `depth` 要說得出「多深」，反彈方向才準；只會回答有沒有撞到的，就照原路彈回去。
- 撞多大力算摔車、扣多少體力由遊戲決定，這裡只回報力道和方向。

## 前方的彎和過彎輔助

`bends` 也只算數字，跟 `drive` 一起用。遊戲給路的中心線（可以是一段一段、被圖磚切斷的），每格：

```js
// 沿路往前接 150 公尺。不用每格做，每 0.2 秒一次就夠
if (time > next) { road = traceRoad(roads, state.x, state.z, state.heading, { scale }); next = time + .2; }   // roads：[{points: [[x, z]…], half, oneway}]
const place = road && findOnRoad(road, state.x, state.z, state.heading);      // {at, aside（中線右邊幾公尺）, askew, half}
const input = helpRide(help, asked, state, spec, road, place, { slow: { hold: 5, brake: 4 }, follow: 1 }, seconds);   // help = createRideHelp()
stepDrive(state, input, spec, seconds, scale, depth);
const bend = road && getNextBend(road, place, { hold: 5, below: 22 });        // {distance, way（1 右、-1 左）, speed（公尺每秒）, …}：畫箭頭和建議時速
```

- `hold` 是彎裡用掉多少側向力，越小留越多餘裕；要比車的 `grip` 小不少，輔助才只會讓人不摔，不會讓人更快。
- `slow` 不寫就不自動減速，`follow` 是 0 就不跟路。玩家有按方向就完全聽玩家的；手煞車、倒車、逆著路、離路太遠時什麼都不做。
- 直路不管，油門原樣傳回去。路口挑最直的那條接。
- 每個鏡頭、每種裝置都一樣（不碰畫面和按鈕）；箭頭畫在哪由遊戲決定。
- 範例 `demo/bends.html`（從上面看的彎路，電腦、手機直拿橫拿都能騎）。

## 沿著路找路（導航）

`route` 只算數字。遊戲把路一塊一塊（圖磚）加進去，兩條線有同一個點才能轉過去，只是交叉的（橋）不行：

```js
const net = createRoadNet({ scale });
addRoads(net, tileKey, clipped);                               // [{points: [[x, z]…], oneway, cost, name}]；圖磚會超出自己的邊就先用 clipRoad 切
const route = findRoute(net, car, shop, { heading });          // null：沒有路，遊戲退回直線箭頭
place = followRoute(route, x, z, place);                       // 每格或每隔一下；第一次給 { at: 0 }。{at, left（還剩幾公尺）, aside（離路線幾公尺）}
if (place.aside > 30) route = findRoute(…);                    // 走錯了就重算
const turn = nextTurn(route, place);                           // {distance, turn（弧度，右正）}
```

- `cost` 是一公尺算幾公尺：不想帶人走的小路寫 1.5、2，完全不走寫 `Infinity`。`isClosed(a, b)` 是現在不通的（路障、深水）。
- 兩個點差 0.6 公尺以內算同一個（`join`）：每塊圖磚各自四捨五入。
- 一張圖兩萬段路，找一次約 2～15 毫秒（雲端容器量的），不要每格找。

## 從起點跑到終點，計時計分

`course` 只算數字。什麼算犯規、扣幾分、畫面長什麼樣，都由遊戲給：

```js
const run = createRun({ ...route, halves }, { full: 100, faults: { line: { once: 5, each: 2 }, off: { once: 3, after: 0.2 }, bump: { once: 10 }, fall: { once: 15 } } });
startRun(run, 3);                                              // 倒數 3 秒
for (const event of stepRun(run, { x, z, heading, speed, isRiding }, seconds)) …   // go、astray（離開路線）、back、done
const at = watchLine(watch, yellowLines, pose, spec, run.way, { scale });          // 整台車過線才算
show(holdFault(run, 'line', at.isOver, seconds, at.hasCrossed));                   // 過線扣一次，留在對面每秒再扣
show(addFault(run, 'bump'));                                                      // 撞一下
const result = getResult(run);                                 // {score, seconds, top, faults: [{name, times, seconds, points}]}
if (isBetter(result, kept)) …
```

- 每格都要把車的位置給它，人摔下車、走路時也一樣（`isRiding: false`）：車滑出去的那一段才接得上。車被搬走（一格移動太遠）不算騎的。
- 進度只跟著路長：離開路線就停在那裡，回到離開的地方才繼續。彎可以切，髮夾彎中間不能直接穿過去。
- 從路口、沒畫線的缺口騎到對面，不算跨線，但留在對面照秒扣（`hasCrossed` 是 `false`）。

## 列車在軌道上跑

`rail` 只算數字：畫軌道、畫車、放聲音由遊戲做。路徑從哪來（地圖、手編）它不管。要傳 THREE（原檔用它算車廂姿態）。

```js
const path = Partmoor.createRailPath(THREE, points, { closed: true });   // points: [{x, y, z}]；里程和朝向可省略，由點算
const state = Partmoor.createRailState({ distance: 30 });
const spec = { length: 12, spacing: 8, wheelbase: 1.8, cars: 2, coupling: .8, maxSpeed: 25, acceleration: 2, braking: 3 };
// 每一格：
Partmoor.stepRail(state, { go, brake, reverse }, path, spec, seconds);
for (let car = 0; car < spec.cars; car++) {
  const p = Partmoor.placeRail(path, state.distance, spec, car);           // 這節車中間、路徑高度
  meshes[car].position.set(p.x, p.y + railTop, p.z);   // railTop：遊戲畫的軌面比路徑高多少 meshes[car].rotation.set(p.pitch, p.heading, 0, 'YXZ');
}
```

- 單位是公尺；`heading`、`pitch` 的正方向和 `drive` 一樣（車頭朝下是正的）。
- `state.distance` 是列車的里程，車頭端在它前面 0.95 公尺，停在路線端點時離盡頭 0.3 公尺（兩個都是原檔定的）。跳到某一站用 `fitRail(path, 里程, spec)`，不會超出軌道。
- 不相接的幾條路線：路線第一個點加 `start: true`。開到端點停住（`state.held`），放開再按才到下一條的端點；最後一條的終點在 `spec.loop`（預設開）時回到起點。倒車退到起點就停。
- 環線用 `closed: true`：里程繞回 0，車身可以跨在接縫上。
- `maxSpeed`、`acceleration`、`braking`、`drag` 由遊戲給；倒車最快 25 km/h（原檔定死），`reverseSpeed` 只能調慢。
- 一格最多算 `spec.maxSeconds`（0.1 秒），切走分頁再回來不會暴衝。
- `spacing: 0` 是只有一組轉向架，車身順著軌道。
- 路線比整列車短時不限車身位置；後面幾節會順著端點往後直直排。

### 列車的聲音

```js
const axles = Partmoor.trainAxles(spec);                      // 同一份 spec；不給 axles 用參考專案的車軸位置
const joints = [{ at: 120, gain: .6 }, { at: 455, gain: 1 }]; // 接縫、岔軌的里程
let train = { speed: 0, acceleration: 0 }, was = state.distance, clacks = 0;
// 每一格：
train = Partmoor.stepTrainSound(train, state.speed, seconds);   // {roll, motor, brake（0～1）, note, hz}
for (const hit of Partmoor.trainJoints(was, state.distance, state.speed, joints, { axles, loop: path.closed ? path.length : 0, count: clacks })) { clack(hit.gain, hit.rate); clacks++; }
was = state.distance;
```

- 用錄音的話，馬達播放速度是 `hz / 錄音本身的音高`。
- 音階（`notes`、`step`）、分段滑升（`modes`）、基準音（`root`）在第三個參數給；預設在 `Partmoor.TRAIN_SOUND_DEFAULTS`，是參考專案仿 GTO 變頻器的起步音。
- 一格移動超過 `maxStep`（20 公尺）當成跳站，不出聲；環線給 `loop`，跨過接縫照樣算。
- 真機試聽：未實測。

展示頁 `demo/rail.html`（有彎有坡的環線、兩節車、聲音現場合成）。

### 跟上原專案

原檔在 `vendor/train_sim/`（`pin.json` 記 commit 和 sha256），**一個字都不改**，要改就改 `rail` 這層薄殼。打包時 `scripts/build.mjs` 只把用到的函式抽成 `vendor/train_sim.mjs`。

```sh
node scripts/train-sim.mjs check             # 對方有沒有新版、viewer.js 差在哪
node scripts/train-sim.mjs update [commit]   # 抓原檔、改 pin.json、重打包、跑相容測試；授權檔有變就停
```

不自動合併，換版一定要有人看過差異。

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

## 會動的人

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

腳落地的那一刻看 `man.feet`（兩隻，順序同骨頭的 `.L`、`.R`）：`down` 從 false 變 true 就是踩下去了；`x`、`z` 是站住的那一點，公尺，乘 `man.scale` 才是地圖座標；`turn` 腳尖朝哪（同 `man.turn`）；`sole` 站住的是腳跟 0 還是腳掌 1。腳步聲、腳印（`imprint`）用這個，不要自己照步幅算。只有細算的人（`man.detail` 是 1）有，其他人、播全身動作的人一直是 false。

在手上貼一個傷口或繞一圈繃帶（`wear`）。拿到的網格跟 `people` 的同一種形狀，換一張貼圖、同一組骨頭畫就好：

```js
const bite = Partmoor.wearOn(who, { from: 'Forearm.L', to: 'Grip.L', at: .5, long: .1, around: .1, facing: [-.7, 0, .7], picture: [0, 0, .5, .5] });    // wounds.webp 左上格；材質要半透明、不寫深度
const wrap = Partmoor.wearOn(who, { from: 'Forearm.R', to: 'Grip.R', long: .12, around: Infinity, facing: [.7, 0, .7], lift: .005, picture: [.5, .5, 1, 1] });   // 繞一整圈，不透明
```

人面向 +z，所以骨頭名字的 `.L` 在 -x，是**這個人自己的右手**；字幕要寫左手右手時別寫反。

`man.bones` 是每根骨頭 3 列、每列 4 個數，已含轉向和身高。每人一列放進浮點貼圖（寬 = 骨頭數 × 3），著色器裡取頂點的四根骨頭：點 = Σ 權重 × (三列 · (x, y, z, 1))，再加上人的位置；WebGPU、WebGL2 都一樣。

## 一大群人

```js
const horde = Partmoor.createHorde(THREE, { levels: [near, mid, far], clips, once: ['DeathFront'], max: 1000, distances: [16, 60],
  show: name => !name.startsWith('w_') || name === 'w_spear', tinted: name => name === 'Cloth' });   // 只拿長矛；只有衣服染成軍隊顏色
scene.add(horde.object);
const m = horde.add({ x, y, z, turn, clip: 'Walk', tint: [1, .5, .4] });   // 之後直接改 m.x、m.z、m.turn
horde.play(m, 'DeathFront'); horde.update(dt, camera);                     // 每一格 update 一次
```

`max` 要給到最多會有的人數；超過時，先加入的人優先畫。

## 人身上的光（WebGPU）

```js
// 每個點是什麼（1 皮膚、2 布、3 頭髮）放在頂點資料裡；手機想省就不要呼叫
const what = varying(attribute('what', 'float')), is = n => what.sub(n).abs().oneMinus().clamp();
Partmoor.addBodyLight(THREE, TSL, material, { skin: is(1), cloth: is(2), hair: is(3), strand, strength: 1 });   // 第一次畫之前叫；strand：頭髮的走向（視角空間），沒給就沒有光帶；其他數字在 Partmoor.BODY_LIGHT
```

## 用現成還是自己寫（2026-12）

- **一大群人：自己寫。** three.js 沒有內建「骨架動畫加大量複製」；現成的套件多半綁新版 three.js，遊戲還在 r128。
- **列車：直接用 [train_sim](https://github.com/pondahai/train_sim)（MIT）的原檔**，不改寫、不移植，外面包一層：`drive`、`createRoute`、`createCar`、`motorNote` 照叫；三層音量和壓接縫的式子包在 `createSounds` 裡拿不出來（它自己開 AudioContext、綁網頁按鈕），照抄那幾行，測試跟原檔比對。和原版不同：路徑點由這裡轉成它的取樣（雙精度，原版是單精度）、環線鋪三圈讓車跨過接縫、多節車往後推里程、一格的時間上限放在薄殼。
- **駕駛：自己寫。** 物理引擎的車（cannon-es、Rapier）要整個場景有碰撞體；這裡只要街上開得順、撞到會停，也不綁引擎。

## 浮潛與自由潛游

`swim` 只算眼睛高度和氣，水怎麼畫、什麼聲音另外做。選項寫在 `src/people/move/swim.js` 開頭。

```js
const swim = createSwim({ float: .6 });                                  // 憋氣潛：放開就浮上來
const s = swim.step({ depth, pitch, dive }, seconds);                    // pitch：弧度，往下看是正的
const free = createSwim({ float: .6, hold: true, dive: 30 });            // 自由潛游：放開停在原深度，不限時間
const f = free.step({ depth, pitch, dive, up, forward }, seconds);       // forward：沿視線的 m/s，倒退是負的
```

## 騎士往彎內移（`sit`）
`sitPose(person, seat, how)` 的 `how` 除了坐姿，還能讓騎士在過彎時移到內側；手和腳留在原處，不給就跟以前一樣。
- `side`（屁股往 +x 移幾公尺）、`roll`（背往 +x 倒幾弧度）、`headRoll`、`headYaw`（頭）、`knees: [+x 那腳, -x 那腳]`（膝蓋往外張多少，預設 .12）、`footPitch`（腳尖朝下）。
- 遊戲可以先算直坐、最左、最右三個姿勢，畫的時候照傾角在中間混，不用每格重算骨架。
- 移太多手會搆不到把手：把 `hipFront` 放寬，讓屁股能往前坐。

## 已經踩過的坑

- 加長袖時手臂的布直接沿用皮膚的 UV 會染上膚色；袖子和手要切成兩片，各用各的圖。
- 腳踩地時鎖住腳踝，腳跟抬起那半步就會打滑或膝蓋亂抖：腳踝本來就會動，要鎖的是碰到地的那一點（先腳跟、後腳掌）。`motion` 這樣做，測試量每公尺滑多少。
- 骨架模型直接 `clone()`，每個人都掛在第一個人的骨頭上，一起動：`crowd` 會替每個人重接骨架。
- 人躺下時包圍球還停在站姿，走近就整個人消失：`crowd` 把包圍球放大到躺著也算在內。
- 真的人物模型帶表情變形，加上每人的資料就超過顯示卡 16 個欄位，整批不見：`horde` 關掉變形。方塊人測不出來，要拿真模型測。
- 染軍隊顏色連臉一起染紅：`horde` 用 `tinted` 指定哪些部位染。
- 車貼著牆一直磨，每一小步都准許多深一點點，磨久了就鑽進牆裡：已經碰到時不准再深（`drive` 的 `feel`）。
- 上坡起步被坡度往後拉一點點，就被當成「正在倒車」一直踩煞車，永遠起不了步：引擎直接跟坡度對拉，煞車和阻力才是先拉再擋（`drive` 的 `feel`）。
- 重機用「方向直接決定轉多少、傾角跟著側向力走」（`bank`），鍵盤一按一放每下都扭一次車頭：改成方向決定壓車、壓車決定轉彎（`tilt`），同一條山路車頭的抖動剩十分之一。
- 騎士飛出去以後車一直滑，鑽進護欄和樹叢裡，玩家以為車不見了；一格拉長時一步就跳過薄薄的護欄：`stepFallen` 最多每 25 公分問一次能不能躺在那裡（tin-apocalypse#1401）。
- 彎道中間稍微直一點，就被當成兩個彎，第二個又太短不算，彎還沒過完提示就不見、玩家補油門衝出去：同方向、還有四成彎度就算同一個彎（`bends`）。
- 倒地的人剛好碰到路緣或樓梯邊，一步之內被推出十幾公分，等於用槍打出去：推出的速度要有上限，畫面上另外把整個人抬到地面上（`ragdoll`）。
- 倒地的人卡在樓梯邊一直抖，永遠不算停：除了看速度，也要看一秒內有沒有真的移動（`ragdoll`）。
- 爬起來時每格把 `man.x` 改成屁股的位置，`motion` 就以為他在走，越走越遠：人的位置定在要站的地方，只動骨頭（`ragdoll`）。
- `swim` 原本放開下潛鍵就一直浮上來，沒辦法停在水裡看東西：加 `hold`（預設不開）。
- 從原檔抽函式時，`motorNote` 有個參數叫 `start`，被當成最上層的 `start()`，整個網頁檢視器都打包進來：抽取時參數和區域變數不算引用（`rail`）。

## 卡住脫困（`unstuck`）

```js
const stuck = Partmoor.createStuck();
// 走路時每格
if (Partmoor.stepStuck(stuck, x, z, pushing, dt, scale)) showButton();
// 按下去
const to = Partmoor.findWayOut({ x, z }, { isClear(a, b) {}, isFree(x, z) {} }, scale, goal);   // null：附近沒有空地
if (to) { moveTo(to); stuck.pushed = 0; stuck.wait = 20; }
```

- `scale` 是一公尺幾個地圖單位。最後可傳 `{ after, progress, letGo }`、`{ cell, reach, least, room }` 改秒數和公尺。
- 用現成還是自己寫：自己寫。現成的尋路要先建整張導航網格，這裡只在原地附近一格一格找。
