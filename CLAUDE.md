# 規則（給所有代理）

- 這裡只放「每款網頁遊戲都要、跟玩法無關」的零件。畫法放這裡，數值和風格留在各遊戲；模型在 meshmoor。
- 做新零件前先找現成的：授權可公開再散布、不綁框架、還有人維護，就用它，這裡只包一層。結論寫進那個零件的分冊（`docs/<分類>.md`，分冊表在 README）的「用現成還是自己寫」。
- `src/` 裡一個零件一個檔（太大的見下一條）。零件之間不互相 import，只能用 `src/base/`（沒有狀態、不碰 three.js 和 DOM 的小函式；打包時內嵌進各自的 `dist/`，不掛到 `Partmoor`）。
- 零件實作放在依用途分的資料夾（`src/<分類>/<零件>.js`，分類見 `PARTS.md` 的「src/ 目錄」）。一層超過 10 個零件就往下分。`src/` 最上層只放 `index.js` 和舊路徑的轉接檔（不算在 10 個裡）；已有的轉接檔不能刪、不能放程式。新零件不用做轉接檔。
- 太大的零件可以在零件檔旁開同名資料夾放它自己的檔（`src/<分類>/<零件>/*.js`，例如 `forest`、`ground`）。零件檔只用 `export { … } from` 轉出公開名字（順序照舊）；那些檔不算零件，只能引入同一個資料夾的檔和 `src/base/`，引入不能用 `as` 改同層的名字，檔名不必登記。`npm run build` 把它們併回一個 `dist/<零件>.js`。
- 只有 `light`、`outdoor`、`models`、`batch`、`crowd`、`horde`、`particles`、`rain`、`water`、`underwaterview`、`grass`、`ground`、`grime`、`concrete`、`imprint`、`lens`、`forest`、`indoor`、`warmup`、`sendless`、`keepshaders`、`behind`、`darklights`、`bodylight`、`shoal`、`rail`、`seawaves`、`surf`、`detail`、`seaspray`、`bakedlight` 碰 three.js，而且由遊戲把自己的 THREE 傳進來，這裡不 import、不綁版本；對不上的著色器要提醒並保持原樣，不可以換一半。
- **已經公開的名字、參數、預設值、回傳形狀不能改名、刪掉或換意思，只能新增。** 非改不可就加新名字，舊的留著。用線上載入的遊戲不重新部署就會拿到新版。
- 改 `src/` 後：`npm run build`，`dist/` 一起提交，然後 `npm test` 和 `npm run test:browser` 都要過。
- **每個零件都要顧電腦、手機直拿、手機橫拿。** 新零件和改動三種都要試過；跟操作或畫面位置有關的，在 `test/phone.mjs` 用真的手指跑直拿和橫拿，再加一段電腦。
- 抓取距離、閉氣秒數、視角範圍這類手感數值由遊戲傳進來，不寫死在零件裡。
- 修一個坑就補一條會抓到它的測試，並在那個零件分冊的「已經踩過的坑」加一行（不屬於哪個零件的寫 `docs/tools.md`）。
- 遊戲裡的 `partmoor/` 資料夾是複製品，不要在那邊改；改這裡，再跑 `node scripts/vendor.mjs`。
- 線上版本只用 `node scripts/release.mjs` 換，不要手改 `versions.json`。先只給一款遊戲用，確認沒事再改 `default`。
- 這是公開 repo：不放金鑰、token、私人遊戲的程式碼或內部資訊。
- 加新零件：`PARTS.md`、`README.md` 的表各加一行，分冊 `docs/<分類>.md` 開頭的「零件：」加名字、用法寫在那一冊（`README.md` 只留是什麼、怎麼放進遊戲、總表、授權；測試會抓），容易被各遊戲重做的，在 `scripts/reuse-check.mjs` 的 `SIGNS` 加一條。
- `versions.json` 換版走 PR，`perf` 工作綠燈才合併（tiecuo 的效能關卡）；不要直接推 `main`。

## AI 派工限制（必讀）
開單、接單、認領或修 PR 前先讀根目錄 `AGENTS.md`，依模型家族專用標記及工作邊界挑單。另一家族的專用單不得實作；此規則同樣適用自動工人與臨時接手。其他既有規則不變。
