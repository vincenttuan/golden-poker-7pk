# 7PK 後端部署

1. npm test、npm run build:backend；將 Code.gs 與 appsscript.json 同步至 deployment.json 指定的獨立 Apps Script。
2. 以 vincenttuan@gmail.com 執行 verifyBackendRuntime，確認 verified 等檢查皆 true。
3. 部署為網頁應用程式，執行擁有者、允許所有人存取；所有遊戲命令仍須通過 Firebase Google token 驗證。
4. 記錄正式 /exec URL，以 configure-backend.cjs 寫入 7PK serviceStatus/apiUrl，部署 7PK database.rules.json，再執行 enableBackend。
5. 驗證未授權 HTTP 請求被拒絕、Google 登入、每日獎勵、發牌及重新整理保存；最後發布 GitHub Pages。

不要使用 /dev URL。勿操作 5PK、小瑪莉或聖經問答的 Firebase。憑證只在執行時記憶體使用，不寫入原始碼或輸出。
