# 7PK 單機與雲端驗證邊界

目前所有洗牌、暗牌、積分、每日日期在玩家瀏覽器內。UI 遮蔽與資料封裝僅防誤用，無法防止玩家修改本機資料、時鐘或 JS。Google 登入只證明身分，不證明積分。

## 動作介面

`load()`、`execute(action, payload, revision)`、`subscribe(listener)`、`dispose()`。

雲端命令包含 `game: '7pk'`、`rulesVersion: 1`、`action`、白名單 payload、`revision`、隨機 `requestId`；ID token 放在 Authorization Bearer header。沒有客戶端餘額、結果、牌堆或 uid；伺服器從驗證 token 取得 UID。

|動作|允許 payload|
|---|---|
|deal|bet, mode|
|advance|raise（boolean）|
|double / collect / daily / load|空|
|guess|choice（big / small）|

本機 `reset` 不在雲端白名單。遠端回覆 `{requestId, state}` 必須對應命令，state 不含牌堆，未揭露暗牌為 null。

## 啟用雲端前必要實作

1. 後端驗證 Firebase token 簽章、有效期、aud/iss（僅 golden-7pk-vincenttuan）、Google provider 與 UID；依需要拒絕已撤銷或停用帳號。
2. 由後端持有 CSPRNG 洗牌、完整牌堆、暗牌、所有計分與台灣每日日期。禁止上傳本機 state 作為權威來源。
3. 每 UID 原子交易：檢查 phase/revision、payload 類型和金額上限，再扣分或結算並增加 revision。
4. requestId 冪等回執：重試返回同一結果，不重扣；回執有固定保留容量和重試期限。衝突回覆提供目前權威狀態並定義如何清除待確認命令。
5. HTTPS/CORS、速率限制、請求大小限制、App Check（可用時）、秘密只放後端。前端讀寫規則預設拒絕，只開自己必要顯示資料讀取。
6. 明確遷移政策：雲端新帳／試玩分標記，絕不直接信任本機積分。公式模式可推知牌位，不得混入公平競賽。
7. 部署後端、測試 token 驗證與跨帳號隔離、重放／併發／斷線，才將 service-config 切為 cloud 並設定獨立 endpoint。

雲端接頭尚未對接真實後端；目前測試涵蓋命令過濾與同 ID 重試。接頭故障不會回退本機給分。local/remote 分數不存在自動合併功能。

本機 IndexedDB 在 readwrite transaction 中檢查 revision 並寫入，抵擋連點和多分頁重複結算；失敗交易不變更分數。BroadcastChannel 通知同帳號其他分頁載入新狀態。

## 試玩排行榜（v1.1.0）

RTDB 僅開 `/trialLeaderboard`：已驗證 Google 登入才能讀取依 credits 索引、最多 100 筆的查詢；每人可讀寫自己的 UID 投影，其他所有路徑預設拒絕。規則限制名稱、Google 頭像網址、整數分數與 revision、sourceId，強制 `verified:false` 與 server timestamp，拒絕額外欄位和刪除。

這是刻意接受客戶端分數的試玩區，驗證欄位型別不代表驗證輸贏。分數可被本機修改；未來正式排行榜必須使用不同路徑和伺服器唯一寫入來源。同一 sourceId 的舊 revision 不得覆蓋較新資料，跨裝置允許最近同步裝置更新。UI 清楚標示未驗證、只含 CREDIT，不傳牌局或 email。

贏分後 `guess` 可直接從 SHOWDOWN 執行，或從既有 DOUBLE 存檔繼續；同一原子動作驗證正獎金、猜測選項與最多五關。7 平手轉入 DOUBLE，不增加已過關數，收分後不能再猜。

參考：[Firebase Google 登入](https://firebase.google.com/docs/auth/web/google-signin)、[驗證 ID token](https://firebase.google.com/docs/auth/admin/verify-id-tokens)。
