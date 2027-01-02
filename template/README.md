# 我的遊戲

從 [partmoor 的範本](https://github.com/sunososobro-hub/partmoor/tree/main/template) 複製出來的。現在只有一個會走的方塊；首頁、進場、操作、暫停、存檔、統計、固定幀數、開場紀錄都接好了。

## 開工

```sh
git clone https://github.com/sunososobro-hub/partmoor        # 已經有就 git pull 到最新的 main
cp -r partmoor/template my-game && cd my-game
npm run parts -- ../partmoor                                 # 複製零件，記下是哪一版
npm start                                                    # 打開它印出來的網址
```

`site/partmoor/`、`test/partmoor/` 也要提交，不要改裡面的檔。

## 複製後要改的

| 順序 | 哪裡 | 改什麼 |
|---|---|---|
| 1 | `site/config.js` | `id`（存檔和統計的名字，上線後不要再改）、`title`、`tagline`；首頁、幀數、要哪些零件也在這裡 |
| 2 | `site/index.html` | `<title>` |
| 3 | `package.json` | `name`，改完跑一次 `npm install` |
| 4 | `site/game.js` | 玩法，整個檔重寫。留著 `createGame` 回傳的名字：`load` `start` `state` `look` `step` `resize` `draw`，接線就不用動 |
| 5 | `test/` | `game.test.js` 後兩項和 `play.mjs` 裡「走了多遠」跟著玩法改 |

`site/main.js` 是接線，通常不用動。先看 partmoor 的 [PARTS.md](https://github.com/sunososobro-hub/partmoor/blob/main/PARTS.md) 有沒有現成的再寫；3D 遊戲加 `models` `warmup` `light`，有素材加 `assets`。

## 檢查

`npm test` 看零件是不是同一版。`npm run test:play -- shots` 用真的手指（直拿、橫拿）和滑鼠鍵盤玩一遍，圖放在 `shots/`；先 `npm install && npx playwright install chromium`。推上 GitHub 後每張 PR 自動跑。

## 零件換版

更新 partmoor 後再跑一次 `npm run parts -- ../partmoor`，看過再部署。遊戲開啟時先拿線上的零件，連不上就用自己帶的。想不部署就換版：在 partmoor 的 `versions.json` 加這款一行（`node scripts/release.mjs my-game`）。

## 上線

- **部署**：`.github/deploy.example.yml` 是範例，檔頭寫了要準備什麼。只有 `site/` 會上線。
- **統計**：預設關著，什麼都不送。要開就改 `config.js` 的 `stats`，後端照 [partmoor 的說明](https://github.com/sunososobro-hub/partmoor/blob/main/docs/net.md#裝後端) 裝。
