# 工具與檢查（不是零件）

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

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

頁面有 `<html data-pm-turned>`（畫面轉 90 度畫，`docs/control.md`）時，手指座標、`f.box`、`f.W`、`f.H` 都講畫面的，`fingers` 自己換成網頁座標去按；`await f.turned()` 回 `'left'`、`'right'` 或 `null`。截圖拍的是直的網頁。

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

## 素材清單和檢查

`needs.json` 列出哪個零件要 meshmoor 的哪些檔。`scripts/needs-check.mjs` 拿某一版的素材清單比對，缺檔就不過。遊戲帶自己用的兩個版本號，在 partmoor 的完整 clone 裡跑（零件名只給遊戲用到的；不給就全部）：

```sh
node scripts/needs-check.mjs --partmoor <遊戲用的 commit> --meshmoor <games/<遊戲>/version.json 的 ref> people motion wear
node scripts/needs-check.mjs --meshmoor main                                   # 這份 partmoor 對最新的線上清單
node scripts/needs-check.mjs --library ../meshmoor --meshmoor origin/main      # 不連網，讀本機的 meshmoor
```

- 回 `0` 齊全、`1` 缺檔、`2` 沒檢查成（清單讀不到、版本不對、名字打錯）。`2` 不是通過。
- 線上清單是 `https://models.jovenven.com/r/<commit>.json`；`--library` 照 meshmoor `tools/r2/upload.py` 的規則算，搬過家的檔舊名字也算在。
- 清單出現之前的 partmoor 版本沒有 `needs.json`：不給 `--partmoor`，用這份的清單問（可能比那一版要得多）。
- 沒列的：`grass` 不要素材（草叢是程式做的）；地面貼圖、遠山樹冠貼圖、音效、車和魚的模型由遊戲自己挑。
- 模型外掛的貼圖不用列：檢查會打開清單裡的 `.glb`，照「那一版」模型的引用去查（舊版引用的比較少）。走線上時會因此下載這些模型。
- 新零件用到素材：在 `needs.json` 加一條。原始碼裡寫了檔名卻沒列，`npm test` 會紅。
- 目前沒有接進 CI；要接另開單。

## 線上載入：`loader.js`

複製到遊戲裡，用法在檔頭。遊戲同時打包了零件的，用 `whole: true`（不給就是原本的行為）：

```js
const P = await loadPartmoor('my-game', { parts: ['input', 'quality', 'stats'], pin: '<40 字 commit>', whole: true,
  check: P => typeof P.createInput === 'function' }).catch(() => globalThis.Partmoor);   // 失敗：打包版原封不動
```

- 上次可用的版本（每台裝置記一個，換 `pin` 就作廢）不等 `versions.json` 就開始抓；清單仍然作主，清單讀不到才直接用它。
- 所有零件一個請求（jsDelivr 的 `combine`；`cdn` 改成不是 `…/gh/…@` 的網址就一檔一個請求）。
- 全部到齊、同一個版號、`check(P)`（可不給）說好，才換上 `globalThis.Partmoor`。

## 複製的檔是哪一版

`vendor.mjs` 複製完會列出那個資料夾每個 `.js` 的版號，混版就提醒；只看不複製：`node scripts/vendor.mjs --check ../my-game/partmoor`。版號取自 `dist/` 檔的第一行，沒有那一行的（手抄的 `src/`、`server/`）列 `?`、不算混版。同版號、不同 commit 分不出來。

## `dist/` 是壓過的，要讀看 `src/`

`npm run build` 產生的 `dist/<零件>.js` 沒有註解和多餘空白，下載量約少四成。參數說明、原理、踩過的坑都在 `src/` 那一份；`src/` 的註解照常寫，玩家不會多下載。

- **只丟註解和空白**（`scripts/strip.mjs`）。變數和屬性的名字、數字、字串都和 `src/` 一樣：別人用名字叫得到，把函式轉成文字丟給 worker 的（`pictures`）、用字串比對改 three.js 著色器的照樣能用。字串裡的註解（著色器）也不動。
- 每個檔壓完會再讀一次，和壓之前不是同一支程式，打包就停。
- 第一行是版本、授權、來源（`vendor.mjs` 靠它認版號）。收了別人程式的零件多一行著作人，全文在 `NOTICE`：同一個版本的網址裡有，`vendor.mjs` 也會一起複製。哪個零件要寫誰，打包時從 `NOTICE` 讀；授權也照那一段標（MIT 或 Apache-2.0，`scripts/notices.mjs`）：寫了不認得的授權、缺全文，打包會停。全文不在 `NOTICE` 裡的寫一行 `Full text: vendor/<名字>.LICENSE`，`vendor.mjs` 會把那個檔一起複製到遊戲。**新收的程式，在 `NOTICE` 那一段的第一行寫上 `(and dist/<零件>.js)`**，`src/` 寫了著作人而 `dist/` 沒有，`npm test` 會紅。
- 兩張 PR 都改到 `dist/`：不要手動解衝突，併完 `src/` 重新 `npm run build`。
- `loader.js` 不壓：它不從線上載入，是複製進遊戲、跟遊戲自己的程式一起打包的，檔頭就是說明書。

## 瀏覽器測試怎麼跑

本機 `npm run test:browser` 照舊跑全部；`node test/run.mjs water grass` 只跑點名的。GitHub 上把同一批測試照秒數分成 3 個平行工作：

- **PR 按改到的檔挑**：每支測試會用到哪些檔，由 `test/run.mjs` 從程式裡的引用自動算（測試檔 → 展示頁 → `dist/` → `src/`）。再加一組每次都跑的 smoke：`loader`、`dash`、`webgpu`。
- **一律跑全部**：`src/base/`、`tools/`、`.github/`、`loader.js`、認不得的檔，還有每天 03:53 一次（紅了自動開單）。合進 `main` 不重跑。
- **換版號、登記新測試不算改到**：版號會寫進每個 `dist/` 檔，只差版號的不算；打包程式看它產生的 `dist/` 有沒有變。
- **`test` 是總結工作**，合併只看它：任何一批紅、被取消或沒跑，它都紅。

加一支瀏覽器測試：放 `test/<名字>.mjs`，在 `test/run.mjs` 的 `TESTS` 加名字和秒數；漏了 `npm test` 會紅。批數要改就改 `BATCHES` 和 `test.yml` 兩處，不一致也會紅。

## 用現成還是自己寫（2026-12）

- **手指測試：用 [Playwright](https://playwright.dev) 送觸控**，這裡只補多指、滑動和按鈕位置的檢查。不包進來，要自己裝。
- **線上載入自己寫**：要的是「照 `versions.json` 換版、整批一版、失敗退回打包版」，通用的模組載入器不管這些，拼檔交給 jsDelivr 的 `combine`。

- **去註解和空白：讀程式用 [acorn](https://github.com/acornjs/acorn)**（MIT，8.19.2 原檔放在 `vendor/acorn.mjs`，換版就換那個檔），自己只寫「哪裡可以不留空白」。esbuild 和 terser 會把程式重印一遍，同樣只去空白時全部零件加起來只差約 1 KB；而且 CI 的 `npm test` 不裝套件，一個放在庫裡的檔才能每台機器都產生一模一樣的 `dist/`。沒有改短名字：別人要用的名字和著色器拼字都不能賭。

## 新遊戲範本怎麼測

[`template/`](../template/README.md) 是給人複製的遊戲，零件複製品不放在這裡。`test/template.mjs` 照它的說明做一遍：複製到倉庫外的空資料夾、跑 `npm run parts`、跑範本自己的 `test/play.mjs`（直拿、橫拿、電腦從首頁玩到重新載入，全程斷網），再查線上優先、斷線退回自己那份、統計預設不送。`test/template.test.js` 對清單、設定和接線。`vendor.mjs` 認得兩個不是零件的名字：`fingers`（測試工具）和 `loader`（`loader.js`）。

## 已經踩過的坑

- 選單關掉只拿走自己那個暫停原因：切到別的分頁再回來，`hidden` 還在，遊戲就停著不動。`onClose` 要叫 `pause.resume()`（範本的 `test/play.mjs` 有測）。

- 去空白會黏在一起的不只兩個字：`+ +b`、`/ /x/`、`/x/ in y`、`1 .toFixed()`、`< !--b`，`return` 後面的換行也有意義。都寫在 `test/strip.test.js`。

- 素材路徑只寫在說明文字裡，素材搬家沒有東西會發現：列進 `needs.json`。

- `loader` 的 `whole: true` 用 `fetch` 加 `blob:` 腳本組裝：網頁有 CSP 的話，`connect-src` 要放 CDN、`script-src` 要放 `blob:`，否則只會退回本地。所有零件合成一個檔，慢網路可把 `timeoutMs` 調大（取檔上限是它的兩倍）。
- `whole: true` 的本地資料夾走 script 標籤：載入中 `Partmoor` 只有正在到的零件，要等 `loadPartmoor` 完成才用；超時的本地檔晚到仍可能寫進去。
- `loader` 換版本前會丟掉整個 `globalThis.Partmoor`：遊戲打包在裡面的其他零件跟著不見。這種遊戲給 `keep: true`。
- 在沒有螢幕的 Chromium 拍 WebGPU 畫布是空白的：畫進 `RenderTarget` 再讀出來；瀏覽器要加 `--use-vulkan=swiftshader --use-angle=vulkan --disable-vulkan-surface`。
- 沒有反鋸齒（`antialias: false`）又直接畫到 WebGPU 畫布，在 GitHub 的機器上軟體顯示卡整個垮掉（`A valid external Instance reference no longer exists`、`Device was destroyed`），本機不會：測試裡畫進 `RenderTarget`。
- 按路徑挑測試最怕漏挑：檔名是拼出來的（`'dist/' + 名字`），從文字就找不到。`test/run.mjs` 跑每支測試時會記下它真的讀了哪些檔，有對不上的就紅；在那支測試裡用註解把路徑寫全就好。
- Playwright 的 Chromium 只快取瀏覽器不夠：中文字型是 `--with-deps` 用 apt 裝的，比下載瀏覽器還久，少了它中文寬度會變。字型和瀏覽器一起放進快取。
- 畫面轉 90 度畫時 `getBoundingClientRect` 講畫面座標，手指卻按在網頁座標上：`fingers` 看到 `data-pm-turned` 就換算。
- 改了視窗大小後固定等幾百毫秒就按下去：慢的機器上版面還沒跟上，手指按到舊位置（`test/boardview.mjs` 在 CI 紅過）。等到版面真的跟上（`waitForFunction`）再按。
