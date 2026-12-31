# 存檔、亂數、線上數字、裝置（`src/data/`）

零件：`save` `random` `config` `startlog` `device`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 存檔、亂數

```js
const save = Partmoor.createSave('my-game');            // 鍵名是 my-game-xxx；舊程式直接寫進去的純文字、'1'、'0' 也讀得懂
save.set('best', 42); save.get('best', 0);              // 第二個值是預設，存的東西種類不對也會回預設
save.update('times', t => [...t, 42].sort((a, b) => a - b).slice(0, 5), []);

const random = Partmoor.createRandom('chapter-1');      // 同一個種子每次都一樣；整數種子跟常見的 mulberry32 數字相同，換過來地圖不會變
random.int(1, 6); random.pick(list); random.pick(list, x => x.weight); const trees = random.fork('trees');
```

## 開場紀錄

```js
const log = Partmoor.createStartLog('my-game', { mayBeSafe: screen.touch });   // 載大東西之前；log.last 是上次，open: true 就是突然斷掉
if (log.safe) useLightPicture();                         // 連續兩次沒撐住；玩家要改回來：log.forget() 再重新整理
log.reach('進城', 'WebGPU'); log.play(dt);               // 走到哪、每格玩了多久；玩滿兩分鐘就算成功
log.fail(error);                                         // 頁面自己知道壞了（顯示卡斷線）
```

紀錄只留在這台裝置，不會送出去。範例：`demo/starts.html`。

## 線上設定檔

```js
const n = await Partmoor.loadConfig({ files: ['config.json', 'https://raw.githubusercontent.com/me/repo/main/my-game.json'],
  section: isPhone ? 'mobile' : 'desktop', limits: { fog: [0, 2], buttonRight: [0, 120] } });   // 後面的檔案蓋過前面的
Partmoor.placeButtons({ right: n.buttonRight });
```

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

- **存檔、亂數、主迴圈、字幕、分享：自己寫。** 每個都只有幾十行，現成套件的重量都在這裡用不到的地方。亂數用公開的 mulberry32 算法。
- **裝置分級：自己寫。** 幾十行。detect-gpu 靠顯示卡型號查跑分表，要多下載一份表，而 iPhone 不給型號。

## 已經踩過的坑

- iPhone 記憶體不夠時直接關掉頁面再重開，沒有錯誤也沒有事件：先寫下「正在玩」，正常離開才改掉，下次看到還在就是斷掉（`startlog`）。
- 設定檔打錯一個字整個遊戲壞掉：只收名單上的數字，錯的那一項忽略，用前一層的值。
- 無痕視窗或 App 內建瀏覽器擋掉存檔，一讀就整個遊戲掛掉：`save` 不會丟錯，這次玩還記得。
- 空間滿了寫不進去，下次讀到舊的值：`save` 這次先記在記憶體，蓋過舊的。
- 用 `Math.random` 擺地圖，兩台手機看到的不一樣；多擺一棵樹，後面的房子全部移位：`random` 用種子，每件事 `fork` 一份。
