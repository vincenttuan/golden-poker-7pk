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

## 2.2.0 單局高分挑戰

正式部署第 10 版起，一般發牌不使用舊版 HIGH_SCORE_* 屬性。只有發牌時明確選取 tier-v1 才套用公開規則，機率以伺服器扣底注前的積分為準。重新整理或換裝置後，可從 challengeBp 讀取該局機率。verifyChallengeRuntime 使用合成牌局，不寫入玩家資料。後續改版請保留一般模式不篩牌及舊版回執相容性。

## 前端更新

每次發布須同步調整 dist/client-release.json、dist/client-update.js 中的 clientVersion、package.json 與 HTML 和模組的版本參數。版本必須遞增。autoUpdate 設為 false 時只提示，不自動重新載入。每五分鐘檢查一次 GitHub Pages 靜態版本資訊，閒置 60 秒、安全完成本局且沒有待確認操作或配對時才允許自動載入。更新檔不可指定跳轉網址。
