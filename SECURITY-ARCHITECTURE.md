# 7PK 雲端安全架構

## 信任邊界

GitHub Pages 僅呈現已公開的狀態。Apps Script 使用 Google accounts:lookup 驗證 Firebase ID token，核對 7PK 專案 audience/issuer、UID、Google 登入來源、到期時間、停用及撤銷界線。請求不接受玩家指定 UID、分數、牌組、結果、時間或 reset。公開 API URL 與 Firebase Web API key 不是安全憑證。

伺服器以 Script Properties 私密 DRAW_SECRET 與 HMAC-SHA256 產生抽樣值，採 rejection sampling 與 Fisher–Yates 洗牌；不使用瀏覽器亂數。54 張牌與帶牌模式在開局固定，之後加注不重洗。比倍抽樣只含 52 張標準牌，7 為平手。

## 儲存與重送

accounts/{uid} 是單一原子範圍，包括 private game、白名單 public、revision、最近 16 筆回執。Firebase ETag + If-Match 最多重試三次，同一帳號衝突不能覆蓋新結果。requestId 相同但 action/revision/payload 不同會拒絕；回執淘汰後仍由單調 revision 阻止重播。

RTDB 不儲存空陣列和 null，讀取會還原必要空欄位；不替缺漏或不合法的餘額補發起始分。新帳號 500 分只在不存在且 load 時建立。舊單機 IndexedDB 與 trialLeaderboard 完全不匯入正式帳號。舊試玩排行保留但禁止客戶端讀寫。

前端只讀自己的 accounts/{uid}/public。暗牌未翻前為 null，剩餘 deck、內部欄位與秘密不傳回。所有積分、牌局、正式排行、服務設定均禁止客戶端寫入。排行榜僅供已驗證 Google 玩家以 credits 排序最多讀 100 名，由後端使用單玩家 CAS 投影，慢到的舊積分不能蓋掉新積分。

前端 pending 只保存命令，不保存 token；暫時失敗重用原 ID，永久拒絕清除待確認命令。較晚的回覆不覆蓋較新 revision。網路或後端失敗不改成本機計分。Google 登出或切換帳號釋放訂閱。

## 開發者在線狀態

沿用小瑪莉開發者身分 vincenttuan@gmail.com，Firebase 規則同時要求 email_verified 與 google.com 登入。一般玩家僅可讀寫自己的 presence，最多 8 個固定分頁槽位，限定 session、visibility、伺服器時間 at，拒絕額外欄位。僅開發者可讀其他人的狀態。onDisconnect 自動移除該分頁，登出主動清理；此遙測可被本人干預，僅作 UI 參考，永不參與積分驗證。

## 限制

每個成功動作至少間隔 220ms，請求最多 12KB，回執最多 16 筆；沒有防 DDoS 或 App Check 保證。一般有效動作包含 ID token 查驗、帳號讀寫與排行榜投影，通常約 5 次 URL Fetch；Apps Script 配額與同一擁有者其他遊戲共用，未進行大規模負載測試。若流量成長，可沿用命令介面移到 Cloud Run/Functions。

帶牌模式本來就允許依規則推測關聯，甚至倒推暗牌候選；這是明示的玩法，不屬於隨機公平競賽。安全性保護的是計分權限、私密牌堆與操作一致性。

## 驗證與部署

單元測試包含跨帳號、輸入偽造、重送、碰撞、回執淘汰、台灣換日、RTDB 空欄位還原及 20,000 副帶牌測試。隔離規則模擬器執行 146 項斷言。Apps Script verifyBackendRuntime 寫入獨立 backendChecks 路徑，確認真實 ETag、暗牌、去重與 500/150 規則，不動玩家存檔。

停機時先設 Script Properties GAME_ENABLED=false 與 serviceStatus.gameEnabled=false。不可為恢復遊戲而重開客戶端改分；不要刪除帳號重新補發起始分。

參考：[Firebase REST 條件寫入](https://firebase.google.com/docs/database/rest/save-data#section-conditional-requests)、[Firebase Auth REST](https://firebase.google.com/docs/reference/rest/auth)、[Apps Script 配額](https://developers.google.com/apps-script/guides/services/quotas)。
# 開發者監控 v1

`accounts/{uid}/monitor` 與帳戶餘額在同一 ETag CAS 中更新，保留最近 32 筆已提交事件及累計來源。既有帳戶以啟用時餘額建立 `sources.baseline`、`sources.legacy=true`；不回填不存在的歷史。未收取 WIN 與 CREDIT 分開記錄。

`monitorPlayers/{uid}` 是不含手牌、牌堆或憑證的摘要；`auditEvents/{uid}` 是固定 32 槽容器。投影先寫 audit 再寫摘要，使用各自 CAS 防止舊請求覆寫。投影失敗不回滾計分，下次動作、載入或擁有者執行 `initializeMonitoring` 可修復；超過保留範圍的事件不保證可追溯。

監控摘要、警示及指定玩家稽核只允許已驗證的開發者 Google 帳號讀取。一般玩家與未登入者拒絕，連開發者瀏覽器也不能寫入上述資料、發分或修改牌局。`presence` 是不可信任的在線訊號，不能據此判定作弊。`legacy_baseline`、`large_credit_change`、`balance_mismatch` 僅供人工查核。

後端發牌控制參數存放於 Apps Script 私有屬性；玩家指令不能指定設定，安全公開投影不回傳控制參數。任何發牌控制只在開局選定，保留帶牌公式與牌張唯一性；中途不換牌。

