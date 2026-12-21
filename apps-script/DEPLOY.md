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

## 2.3.0 高手模式

第 11 版起，正式版所有新局按扣底注前的積分使用同一張公開規則表。傳統帶牌和隨機發牌都適用。未滿 1,000 萬為 0%，預設 1,000 萬、5,000 萬、2 億、20 億各為 10%、20%、50%、80%。兩級之間線性計算，無條件捨去至小數點後兩位，20 億以上沿用最後一級。比例表示強制未中獎機率，其他局仍可能自然未中獎。

開發者在 monitor 選取金撲克 7PK，按「調整比例」填入四個介於 0 到 100 且依序不降低的整數。「預覽變更」後按「確認套用」。伺服器儲存後立即套用至新局，已發牌的局維持原設定。若回覆中斷或公開版本落後，用「同步設定」同步伺服器現值。版本衝突時需重新檢查與預覽。

伺服器以 PUBLIC_DEAL_RATES_V2 為準。玩家端透過既有 serviceStatus/dealRates 訂閱接收更新。已達門檻且畫面比例或版本過期時，先拒絕發牌且不扣分。舊版玩家首次按發牌取得提示後，在 90 秒內以相同押分和發牌方式再次確認。快取失效時重新提示。verifyChallengeRuntime 只使用合成資料。

## 前端更新

每次發布須同步調整 dist/client-release.json、dist/client-update.js 中的 clientVersion、package.json 與 HTML 和模組的版本參數。版本必須遞增。autoUpdate 設為 false 時只提示，不自動重新載入。每五分鐘檢查一次 GitHub Pages 靜態版本資訊，閒置 60 秒、安全完成本局且沒有待確認操作或配對時才允許自動載入。更新檔不可指定跳轉網址。
