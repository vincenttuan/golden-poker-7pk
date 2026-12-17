# 金撲克 7PK v2.1.3

深綠絨布金框的懷舊七張電子撲克。Google 登入後由伺服器發牌、加注、結算、比倍與發放每日獎勵；純虛擬積分，無現金或獎品兌換。

- [開始遊戲](https://vincenttuan.github.io/golden-poker-7pk/)
- [原始碼](https://github.com/vincenttuan/golden-poker-7pk)
- 獨立 Firebase：`golden-7pk-vincenttuan`；Apps Script 部署資訊見 `apps-script/deployment.json`。
- 新雲端帳號 **500 分**，每日 **150 分**（台灣時間換日）。舊單機成績不匯入，既有雲端積分不重設。
- 以前的單檔網址已改為導向雲端版，網站不提供訪客單機計分。
- 頁首可同分頁切換小瑪莉／5PK／7PK，目前遊戲是不可點擊的標籤，避免重載。

## v2.1.3 配額暫緩保護

收到明確的 Google 每日 URL Fetch 額度耗盡訊息後，三款同來源遊戲共享最多五分鐘的暫緩狀態；保留待確認命令與既有積分，不自動重送，到期由玩家手動確認。暫緩結束不表示 Google 額度已重設。這版僅更新相容舊後端的前端保護；後端節省投影呼叫的候選仍待雲端驗收，尚未部署。

## v2.1.1–v2.1.2 連線與等待改善

v2.1.2 在雲端餘額確認前顯示「—」，並停用初始遊戲按鈕，避免慢網路時短暫顯示預設積分。

已有雲端存檔時直接使用後端唯讀投影，省去開場的 Apps Script 請求。動作收到相同 requestId 的即時回執後即可顯示結果，不必等待排行榜與監控投影的 HTTP 尾段。所有計分仍由後端原子提交；未知結果保留原命令重試，晚到回覆不會覆寫下一筆操作。

Firebase、token、HTTP 與本文讀取合計最多等候 20 秒；網路恢復後可重試。斷線時保留牌面並暫停操作。登入元件並行載入，其他遊戲的登入初始化改在背景進行；載入逾時顯示重新載入按鈕。

`node scripts/benchmark-cloud.mjs` 可重現純記憶體前後比較，不連正式帳戶。模擬 snapshot 5ms、回執 30ms、HTTP 250ms 時，三次樣本中位數：既有存檔載入 269→15ms（POST 1→0），操作確認 266→46ms。這是等待流程的受控測試，不代表實際網路承諾；正式端點 GET 基準為 919–1672ms，無法據此判定冷啟動時間。

## 規則

初始 **500 分**、底注預設 10 分。54 張含兩鬼百搭；預設本作自訂帶牌公式，可於開局前切換純隨機。

1. 發牌扣底注，發 3 張，第 2 張蓋牌。
2. 選加一份底注或免費繼續，補第 4、5 張。
3. 再選一次，補第 6 張。
4. 最後選一次，翻第 2 張並發第 7 張，七選五結算。

共三次加注決策、四個發牌階段。總押分最多四份底注，餘額不足仍可不加注繼續。每局無換牌。

|牌型|倍率|
|---|---:|
|同花大順|500|
|五梅|250|
|同花順|100|
|四條|40|
|葫蘆|10|
|同花|7|
|順子|5|
|三條|3|
|賭神三條3|15|
|兩對|2|

依正式牌型階級和踢腳點數選最大五張，**不是選最高倍率**。只有最佳牌型是三條且三張 3 為自然牌時有彩蛋；葫蘆、四條不套用。總押分乘倍率為獎金，不另外退底注。

贏分可收分，或直接按大／小比倍：小=A、2～6，大=8～K；7 平手重猜、不扣關數，比倍不含鬼牌。猜對翻倍後可直接再猜，猜錯獎金歸零，最多五關。每日可領 150 分，台灣時間 00:00 換日；沒有重設積分入口。

## 帶牌公式

1→5、2→6、3→7，第 4 張隨機。每局隨機一帶／二帶。A=1、K=13，`(點數 * 2) % 13` 的 0 視為 K；二帶連做兩次。黑桃→紅心→方塊→梅花循環。v1.3.0 起先挑互不衝突的三張主牌並預留公式目標，第 4 張從剩餘牌取出；三組帶牌點數與花色皆精確吻合，不再改動目標牌來順延。鬼牌主牌 52、53 分別映射黑桃 A、K。

這是明確定義的模擬公式，不宣稱是任何原廠 ROM 或機台真實公式。因為可推測牌位關聯，未來雲端公平競賽應禁用或分開處理。


## 安全性與排行榜

正式資料僅由 Apps Script 經過 Google ID token 驗證後寫入。每個帳號的私牌、積分和重送回執透過 Firebase ETag 條件寫入原子提交；客戶端無法直接改分。暗牌未翻前與後續牌堆不下傳。斷線或維護不回退單機；待確認操作保留原 requestId，可重試而不重複扣分。

排行榜只接受伺服器投影。開發者 `vincenttuan@gmail.com` 可查看在線／離線，一般玩家不能讀取其他帳號的連線狀態。狀態表示網站連線仍存在，不代表玩家正在操作；斷線判定可能有延遲，多分頁各自登記。詳細限制見 [安全架構](SECURITY-ARCHITECTURE.md)。

## 帶牌口訣由來

按 H 或「帶牌口訣」展開小抄，底部附 [戲谷官方說明](https://www.funvegas.com.tw/svp_004.html)、[多樂米官方說明](https://www.mjweb.com.tw/htm/rule_7pk.htm)。來源支持牌位關聯與一帶／二帶概念，各家對照表不同；本作乘 2 回繞的口訣是簡化設計，不能當成通用原廠公式。最早發明者和年代未經確認。

## 開發與驗證

```sh
npm test
npm run build:backend
npm run build
npm run serve
```

Node.js 22 以上；遊戲本身無建置依賴。`npm run build` 更新舊單機入口的雲端導向頁。`npm run build:backend` 將引擎及 server 原始碼合併為 `apps-script/Code.gs`，修改後端後需重新部署 Apps Script 版本。

規則測試需 `@firebase/rules-unit-testing`、`firebase` 和本機 RTDB Emulator（9139）；本機可設定 `FIREBASE_TEST_PACKAGE` 指向已安裝測試依賴的 package.json，再執行 `npm run test:rules`。規則部署使用明確專案 `npx firebase-tools@latest deploy --only database --project golden-7pk-vincenttuan`。

快捷鍵：Space 發牌／不加注、Enter 加注、C 收分、←／→ 猜小／大、M 音效、H 小抄。輸入框與對話框保留原生鍵盤行為。

## LINE 開啟方式

從 LINE 點開不帶參數的 7PK 網址，會先嘗試外部 Chrome；若 1.5 秒後仍在前景，再以 `openExternalBrowser=1` 請求外部瀏覽器。LINE 內不載入 Google 登入，並提供 Chrome、預設瀏覽器及複製網址按鈕。帶標記回到 LINE 時不會反覆跳轉；Chrome／Safari 正常直接載入遊戲。手機或 LINE 若阻擋自動跳轉，需點按按鈕或使用 LINE 的外部瀏覽器選單。

參考 [LINE 官方外部瀏覽器參數說明](https://developers.line.biz/en/docs/line-login/using-line-url-scheme/#opening-url-in-external-browser)。

## 三款遊戲共用登入

`dist/arcade-auth.js` 為 arcade-lobby 提供的共享模組副本。一次 Google popup 後，以僅留記憶體的 Google accessToken 分別登入三個獨立 Firebase；不合併 UID 或分數，不透過 URL 傳 token。各遊戲使用具名 app 與 browserLocalPersistence；7PK 舊 default session 以同 apiKey 的 updateCurrentUser 遷移後清除舊 slot。未完成跨遊戲同步會顯示錯誤，登出會登出三款遊戲。
