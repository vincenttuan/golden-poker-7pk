# 金撲克 7PK

台灣懷舊街機風格、深綠絨布金框。由 5PK 的牌面、音效與收分動畫延伸，遊戲規則獨立，沒有現金或獎品兌換。

- 遊戲：https://vincenttuan.github.io/golden-poker-7pk/
- 單檔離線版：[下載 HTML](https://vincenttuan.github.io/golden-poker-7pk/golden-poker-7pk-standalone.html)，儲存後直接用 Chrome／Edge 開啟。
- GitHub：https://github.com/vincenttuan/golden-poker-7pk
- 獨立 Firebase：`golden-7pk-vincenttuan`，Web App `1:831862483112:web:0615da69d3da87c7773a9d`。

## 規則

初始 **1,000 分**、底注預設 10 分。54 張含兩鬼百搭；預設本作自訂帶牌公式，可於開局前切換純隨機。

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

贏分可收分，或直接按大／小比倍：小=A、2～6，大=8～K；7 平手重猜、不扣關數，比倍不含鬼牌。猜對翻倍後可直接再猜，猜錯獎金歸零，最多五關。每日可領 200 分，台灣時間 00:00 換日；可重設本機試玩為 1,000 分。

## 帶牌公式

1→5、2→6、3→7，第 4 張隨機。每局隨機一帶／二帶。A=1、K=13，`(點數 * 2) % 13` 的 0 視為 K；二帶連做兩次。黑桃→紅心→方塊→梅花循環。v1.3.0 起先挑互不衝突的三張主牌並預留公式目標，第 4 張從剩餘牌取出；三組帶牌點數與花色皆精確吻合，不再改動目標牌來順延。鬼牌主牌 52、53 分別映射黑桃 A、K。

這是明確定義的模擬公式，不宣稱是任何原廠 ROM 或機台真實公式。因為可推測牌位關聯，未來雲端公平競賽應禁用或分開處理。

## 本機與單檔

```sh
npm test
npm run build
npm run serve
```

本機網址 `http://localhost:5177`。無 npm 相依套件；使用 Node.js 22 以上。`dist/golden-poker-7pk-standalone.html` 包含完整 HTML、CSS、JS、原創 SVG 牌面及合成音效，直接開檔即可玩；不要求網路、後端或登入，無外部字型。使用現代 Chrome／Edge 以支援 IndexedDB、Web Crypto 及 Web Audio。

線上版維持 5PK 的置中 Google 登入視窗、點擊才開帳號選擇、登入成功自動關閉、登出和內嵌瀏覽器提示；也能直接選單機試玩。完整牌局只存此瀏覽器 IndexedDB，按 Google UID／訪客分開，無跨裝置同步。Firebase 負責登入與試玩排行榜投影。Google 登入需網路與授權網域；單檔 file:// 版不啟動 Firebase 登入，排行榜提示到網站登入查看。

快捷鍵：Space 發牌／不加注、Enter 加注、C 收分、←／→ 直接猜小／大、M 音效、H 顯示／隱藏帶牌口訣。輸入框、對話框和按鈕有焦點時保留原生鍵盤行為；H 在一般按鈕有焦點時仍可切換，輸入欄、文字編輯及對話框除外。

## v1.3.1 頁首版本號

頁面最上方「經典遊藝場」旁顯示版本號，桌機與手機皆適用；下方版本號同步保留。

## v1.3.0 口訣精確配牌

傳統模式從洗過的 54 張牌依序挑主牌，同時保留一帶／二帶的公式目標。候選主牌或目標若與已選牌衝突就略過；取得三組後，再從未佔用的牌挑第 4 格。三組皆精確遵守點數與花色公式，完整 54 張不重複；發牌前即完成配牌，不依加注與輸贏重算。純隨機、賠率、七選五及比倍規則未變。

舊版進行中牌局原樣保留，下一局才採新版；`formulaRules: 2` 區分新版牌局，小抄會標明舊局限制。因主牌抽樣改為避開關聯衝突，傳統模式的牌型分布也可能改變，並未調整賠率補償。

## v1.2.0 帶牌口訣與牌位小抄

牌桌狀態列右側新增金色「📖 帶牌口訣 (H)」，預設隱藏。按鈕或 H 可切換成「✖ 隱藏口訣 (H)」。深綠金框面板在正常文件排版中展開，不覆蓋牌面或操作按鈕，不使用會阻擋遊玩的模態視窗。手機內容可獨立捲動。

內容包括 1→5／2→6／3→7／第 4 格隨機圖解、兩欄完整點數口訣、三步順口溜與即時提示。提示只使用已公開的第 1、3、5、6 格及本局既有的帶法標示，不讀取第 2 格暗牌或剩餘牌堆；發牌動畫尚未翻開的牌也不參與提示。小抄說明新版精確預留、K 固定點及鬼牌映射；舊版未完成牌局會明確提示可能順延，逆算只依公開牌列候選。純隨機模式會提示口訣不適用。

完整可直接執行的修改後程式碼為 `dist/golden-poker-7pk-standalone.html`。分檔位置：`dist/index.html` 的 `cheatSheetPanel`／`cheatSheetButton` 是 HTML，`dist/theme-7pk.css` 開頭是樣式，`dist/cheat-sheet.js` 是提示與切換模組，`dist/ui.js` 負責掛接畫面及 H 鍵。計分、洗牌、帶牌公式與牌局狀態機未變動。

## v1.1.1 預設帶牌公式

新牌桌、重設及重新開啟後的下一局預設傳統帶牌公式；已進行中的牌局仍沿用原模式。保留純隨機選項。

## v1.1.0 操作與排行榜

押分 −10／＋10 與底注欄位移至左下方，與 5PK 同位置；牌局中同一區域改顯示加注。移除獨立比倍按鈕，右下角明確顯示版本號。

Google 登入後將名稱、頭像、目前 CREDIT 同步到獨立 RTDB `/trialLeaderboard/{uid}`，只在開啟排行榜且頁面可見時訂閱前 100 名。同分並列、後續跳號、0 分可列入，未收 WIN 不算排名，標出自己。不公開 email、牌堆與暗牌。

這是**尚未雲端驗證的試玩排行榜**。每 UID 只能寫自己的有限欄位，分數仍是客戶端計算，不能視為防作弊或正式競賽排名。同裝置透過 revision 防止舊請求覆蓋；跨裝置則以最近同步的裝置進度為準，並不合併或下載另一裝置存檔。排行榜連線失敗不阻擋單機牌局。

## 架構與未來雲端驗證

- `dist/engine.js`：純狀態機及七選五演算法，遍歷 21 組；每組最多 13² 種鬼牌點數，依自然牌檢查同花可能性，支援五梅及 A2345。
- `dist/game-service.js`：IndexedDB 原子交易、牌局 revision 防重複扣分、分頁更新、顯示狀態去除牌堆及暗牌。
- `dist/secure-service.js`：預留 HTTPS + Firebase ID token 接頭、動作白名單、requestId、revision、逾時同 ID 重試；不傳餘額／牌堆／中獎結果。
- `dist/service-config.js`：目前固定 `local`。雲端後端尚未部署；切換前須落實 [安全架構](SECURITY-ARCHITECTURE.md)。
- `dist/ui.js`：畫面、登入、動畫、快捷鍵。
- `scripts/build-single.mjs`：由同份模組產出完整單檔，不需手動維護第二套規則。

本機存檔可被使用者修改，**未具伺服器防作弊保證**。未來應新建可信任積分或標記試玩積分，不能直接將本機分數視為驗證分數。試玩排行使用獨立路徑，不寫入其他遊戲或未來可信任排行榜。

## 部署

GitHub Actions 在 main 推送後測試、重新產生單檔，僅發布 `dist/`。

```sh
npx -y firebase-tools@latest deploy --only auth,database --project golden-7pk-vincenttuan --non-interactive
```

Firebase Google 登入授權 `vincenttuan.github.io` 與 `localhost`，回呼使用獨立 Firebase 自有網域。RTDB 為 `golden-7pk-vincenttuan-default-rtdb`（asia-southeast1），僅存試玩排行榜。未開啟付費方案、Firestore 或計分後端。

排行榜規則驗證：啟動 `firebase.emulator.json` 中 port 9139 的 Database emulator，再執行 `node tests/security-rules.mjs`。需開發相依套件 `@firebase/rules-unit-testing` 與 `firebase`；也可用環境變數 `FIREBASE_TEST_PACKAGE` 指向已安裝這些套件的 package.json。涵蓋未登入／錯誤 provider、跨 UID、額外私密欄位、不合法分數及無限制查詢拒絕。
