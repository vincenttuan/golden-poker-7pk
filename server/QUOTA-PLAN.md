# 7PK 呼叫額度修正（已部署）

正式前端 v2.1.3 已發布配額暫緩保護。後端來源 d583d57 於 2026-12-18 00:34（台北）更新既有同部署至 Apps Script 版本 6；單次正式 GET 回傳 quotaVersion:1。未操作玩家牌局、積分或轉帳，未新增 scope、trigger 或啟用轉帳。

## 呼叫預算

以下由實際產生的 Code.gs 在記憶體 RTDB／Google mock 執行，計算每次 UrlFetchApp.fetch 嘗試，含失敗與 412。不將 fetchAll 包裝視為單次額度。

|情境|URL Fetch 次數|
|---|---:|
|首次建立帳戶、投影均未快取|9|
|已有投影快取的新動作|6（驗證 1、帳戶 GET/PUT 2、投影 PUT 3）|
|已有投影快取的重送／既有 load|2（驗證、帳戶 GET）|
|快取過期後的既有 load，投影內容未變|5|
|快取不存在／損壞／提前失效／不可用的新動作|9|
|單一快取投影遭較新版本更新|7（412 後 GET，不覆蓋較新投影）|
|帳戶 CAS 一次衝突後成功，投影快取有效|8|
|帳戶與三投影各衝突兩次、第三次才成功，冷快取|25|
|帳戶連續三次 CAS 衝突、停止操作|7|
|首次明確每日額度錯誤發生於登入查核|1 次失敗嘗試|
|已知每日額度暫停期間|0|
|畸形、明確過期、錯誤專案／provider 的 token|0|
|帳戶已提交後，第一個投影發生日配額錯誤（暖快取）|4，回報成功及 quota|

沒有衝突的一般新動作由原本 9 次降為 6 次（少三個投影 GET）。此處是外部呼叫節省，不能當成使用者畫面快 33% 的證明。

Properties 每個正常 POST 只額外讀一次熔斷欄位，不在每個 fetch 重讀。合計一般 load／重送 2 reads、首次無額外發牌設定的 deal 4 reads；既有發牌設定可能另有讀取。只有偵測明確日配額耗盡時寫一次截止時間；冷卻期間不延長、不再寫。Cache 為每個投影 60 秒、每筆最多 30,000 UTF-16 code units，寫入失敗直接退回安全 GET/CAS。

## 安全與故障邊界

- 快取只有 leaderboard、monitorPlayers、auditEvents 的投影與對應 ETag；登入、canonical 帳戶、私牌、餘額判斷與扣款回執不快取。
- 未驗證 JWT claims 只用來提前拒絕明顯錯誤；通過格式檢查仍必須 Google lookup。Google UID 對照、停用、emailVerified、撤銷時間與到期檢查保留，不自製簽章驗證。
- 每次 PUT 都帶 if-match；412 後在該次操作強制 GET，即使另一個請求重新放入舊快取也不用它重試。舊快取最多造成額外 412，不能覆寫新版本。
- 同一投影的鍵順序與 RTDB 省略 null／空容器不構成內容變更，避免每次 load 重寫。
- 明確英文、繁中及簡中 Google 日配額例外才觸發 resource-exhausted/google-urlfetch-daily/owner；一般 429、短時間節流、其他服務額度與連線錯誤不會跨站傳播。
- 已確認帳戶提交後發生投影配額錯誤仍回 ok:true,state,quota；帳戶 PUT 回覆遺失則保持未知結果，原 requestId 重試由 canonical 回執去重。
- 5 分鐘是暫緩再次嘗試，不是 Google 重設時間；到期不自動 POST 或輪詢。伺服器熔斷欄位屬該 Script，不假稱跨三個專案共用。已在途請求仍可能各遇到一次配額例外。
- 共用前端只存有限期暫緩資訊，同 origin 的三款遊戲可共享；不存 token、UID 或命令，也不改分數。登入／Firebase 即時讀取與既有回執確認不受此提示阻擋。
- 沒有每日 18,000 的各站額度假設、沒有全域剩餘額度承諾、沒有長網路鎖、trigger、新 scope 或轉帳入口。

## 部署驗收紀錄

依整合聊天協調窗口完成最低量驗收。00:33:37 純合成驗收通過（0 UrlFetch、0 Properties）；00:33:52 隔離 CAS 驗收通過（精確 4 次 UrlFetch，playerDataModified:false）。原 repo 的轉帳草稿完整保留，本次不發布入口。此次驗收成功不代表 Google 整日額度已全部重設。

新增編輯器入口 `verifyQuotaRuntime()`：固定測試用 HMAC 向量、投影相等判斷、繁簡英配額判別、typed quota、合成發牌與回執重送驗證。**0 UrlFetch、0 Properties、0 Cache、0 玩家資料讀寫**。它不代表正式 DB 權限或額度已恢復。

本次雲端驗收步驟：

1. 執行上述純記憶體入口（0 次），確認 Apps Script 實際 runtime 可解析新 bundle。
2. 在唯一 `/backendChecks/<uuid>` 隔離位置驗證 GET → 帶 ETag 的 PUT → 舊 ETag PUT 必須 412 → GET 確認新值（**4 次**）。第一個 GET 即遇配額則立即停止。不用玩家 UID、排行榜、帳戶或服務設定，保留小型驗收紀錄即可，不額外刪除。

本輪協調最低方案為 **0＋4 次**；不為驗收額外操作真玩家的 load POST，也不從瀏覽器隱藏狀態擷取 token。正式頁只檢查既有登入與牌局恢復，這些 Firebase 讀取不能算成 Apps Script 交易驗收。未來若已有合成專用帳戶與正規驗收流程，另安排 Google lookup 與 HTTP 往返檢查；目前不宣稱這條完整路徑已在新後端驗收。

任何配額錯誤即停止，不排程反覆驗收；Google token 查核的新前置拒絕路徑已通過本機「格式正確偽造仍必須 lookup、Google 拒絕就不能放行」測試，沒有把未驗證 claims 當成授權。

官方依據：[Google Apps Script 配額（繁中）](https://developers.google.com/apps-script/guides/services/quotas?hl=zh-tw)；[Cache 容量及提前失效規則](https://developers.google.com/apps-script/reference/cache/cache)。三款由同一 owner 執行，共用一般帳戶 URL Fetch 20,000/user/day；Properties 50,000/user/day，額度從首次請求後 24 小時重設，並非固定午夜。其他同 owner 的 Apps Script 也會使用同一額度。
