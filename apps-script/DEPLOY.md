# 7PK 後端部署

1. npm test、npm run build:backend；將 Code.gs 與 appsscript.json 同步至 deployment.json 指定的獨立 Apps Script。
2. 以 vincenttuan@gmail.com 執行 verifyBackendRuntime，確認 verified 等檢查皆 true。
3. 部署為網頁應用程式，執行擁有者、允許所有人存取；所有遊戲命令仍須通過 Firebase Google token 驗證。
4. 記錄正式 /exec URL，以 configure-backend.cjs 寫入 7PK serviceStatus/apiUrl，部署 7PK database.rules.json，再執行 enableBackend。
5. 驗證未授權 HTTP 請求被拒絕、Google 登入、每日獎勵、發牌及重新整理保存；最後發布 GitHub Pages。

不要使用 /dev URL。勿操作 5PK、小瑪莉或聖經問答的 Firebase。憑證只在執行時記憶體使用，不寫入原始碼或輸出。
# 監控升級

部署新的 `Code.gs` 到原有 `/exec` 部署後，由擁有者在編輯器執行 `initializeMonitoring`。此函式僅新增或修復監控基準及衍生投影，不改玩家積分或牌局；保留 serviceStatus 的既有啟用狀態。驗證 `monitorEnabled=true`、`monitorHistoryLimit=32`，以及開發者可讀、一般玩家拒絕讀取。

監控來源使用 `schemaVersion:1`、`gameId:golden-poker-7pk`；空事件物件在 RTDB 可能省略，前端應視為零筆紀錄。最早可追溯時間為 `auditSince`，目前保留範圍由 `oldestRevision` 至 `headRevision` 說明。`initializeMonitoring` 可重跑修復投影而不重設原基準。

