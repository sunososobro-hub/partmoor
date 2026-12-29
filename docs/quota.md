# 省著用免費額度

所有遊戲共用同一個 Cloudflare 帳號：一款燒光，全部一起停。寫任何會連到伺服器的東西之前看這頁。

## 額度（2026-12-29 查 Cloudflare 文件，會變）

| 項目 | 免費 | 用完會怎樣 |
|---|---|---|
| Worker 和 Pages Functions | 每天 100,000 次，全帳號合計 | 當天回錯誤；Pages 的靜態檔不算 |
| D1 | 每天讀 500 萬列、寫 10 萬列 | 當天讀寫都失敗 |
| KV | 每天讀 10 萬次、寫 1,000 次 | 當天那一種失敗 |
| Durable Objects（連線房間） | 每天 100,000 次（收到的訊息 20 則算一次），醒著的時間 13,000 GB-s，約 29 個房間小時 | 房間開不了 |
| **R2** | 每月讀 1,000 萬次、寫 100 萬次、10 GB | **不會停，直接收錢** |

每天的在 UTC 0 點（台灣早上 8 點）重算。**讀的是「掃過幾列」不是「回幾列」**：`count(*)` 和 `NOT IN (SELECT …)` 會把整張表讀一遍；有索引的欄位，寫一列算兩列。

## 檢查清單

上線前一條一條看，答不出來就先不要上。

1. **每位玩家玩十分鐘，各花多少？** 請求幾次、D1 寫幾列、R2 讀幾次。乘上一天一萬人，超過上表就改。
2. **定時送東西**：能不能有事才送？一定要定時就 30 秒以上，切到背景要停。
3. **每格、每次移動**：不可以連伺服器。連線遊戲用 `room`，一秒 10～15 次就夠，沒變就不送。
4. **失敗重試**：有次數上限，越等越久。用 `online`，不要自己寫。
5. **大檔、很多檔**：放 R2 的自訂網域直接讀，不經過 Worker。檔名帶版本，`cache-control: public, max-age=31536000, immutable`。
6. **真的有快取到嗎？** 打開網路面板看 `cf-cache-status`：`HIT` 才算；`DYNAMIC` 就是每次都算 R2 一次。超過 512 MB 的檔、`.json` 和沒見過的副檔名預設都不快取。先請擁有者在 Cloudflare 加快取規則；不能加的，把抓過的留在瀏覽器裡。
7. **公開接口**：前面有 `guard`（每人每分鐘、全部每天），內容有長度上限，拒絕別的網站來的。
8. **資料庫**：計數合併著寫；會長大的表不要整張掃；舊資料會刪。
9. **連線房間**：用會休眠的寫法（`room` 已經是）；空房自己刪；開房也要過 `guard`。
10. **排程**：十五分鐘一次以上，沒事就早點結束。
11. **超量收錢的**（R2、付費方案）：後台設用量通知。
12. **滿了的樣子**：伺服器回 429 時，遊戲還能一個人玩，不跳錯誤、不一直問。

## 怎麼接

後端，放在最前面：

```js
import { guard } from './partmoor-guard.js';          // 複製 server/guard.js
export async function onRequest({ request, env }) {
  const no = await guard(request, env.DB, { game: 'my-game', what: 'board', perMinute: 60, perDay: 5000 }); if (no) return no;
  // …原本的程式
}
```

- `perDay` 用「帳號一天的額度 ÷ 這個接口一次花多少 ÷ 遊戲數」估，留一半給別款。
- 數字不是一次不差：每個 Worker 分身最多多放 `every`（50）次。它自己大約每 50 次才寫一列。
- 房間：`enterRoom(request, env.ROOM, { origins, guard: r => guard(r, env.DB, { game: 'my-game', what: 'room', perMinute: 10, perDay: 2000 }) })`。
- **擋不住的**：被擋掉的請求還是算一次 Worker 請求。要在進 Worker 之前擋，得在 Cloudflare 後台設限速規則，這要擁有者設。

遊戲：

```js
const online = createOnline({ on: (up, why) => { onlineButton.disabled = !up; if (!up) say(why === 'full' ? '今天連線額滿，先單機玩' : '連不上，先單機玩'); } });
const board = createBoard({ game: 'my-game', online });
const answer = await online.ask(() => fetch('/api/thing')); if (!answer) playAlone();
```

滿了就記住幾點再開，重新整理也不會再問；到時間後，下一次有人問才會再連。它自己不會去敲門。

## 自動檢查

`scripts/quota-check.mjs` 在 PR 上擋**新增**的這幾種（舊的不算）：`poll` 定時連線、`forever` 無限重試、`nocache` 關掉快取、`put` 寫 KV 或 R2、`cron` 太密的排程、`open` 沒上限的公開接口。真的需要，在 PR 內文寫一行：

```
額度 poll：只有房主、每分鐘一次，一局約 10 次
```

它只認寫法，看不出每位玩家花多少，也看不出套件裡面做了什麼；第 1 和第 6 條還是要人看。

## 踩過的坑

- **地圖圖磚（tin-apocalypse#893）**：網域沒設快取規則，`.pmtiles` 預設不快取，每次都算 R2 一次；套件在 Windows 的 Chrome 又關掉瀏覽器快取。轉個頭就全部重抓，電腦開一次頁面可以上萬次讀取。改成抓過的留在瀏覽器裡。
- **圖磚經過 Worker（2026-12-25、26）**：一天最多六萬多次，占掉全帳號一天額度的大半。12-26 改成直接讀 R2 的網域之後，Worker 只剩幾百次。
