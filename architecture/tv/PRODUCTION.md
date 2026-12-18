# TV 雲端正式版 1.0.0

## 本次實際部署方案

使用者於 2026-12-18 明確選擇共用原本 7PK 正式積分、每日領分與排行榜，保留不公開入口。本次新增 /tv.html、/tv_control.html、/tv/ 靜態檔案；保留 /tv-preview/ 試玩版本。

此版本採手機作為既有 CloudGameService 的另一個操作介面，TV 僅作配對顯示器。相較早期 README 的伺服器控制租約設計，此方案不新增 TV 專用計分權限、後端配對 API、控制權鎖或正式 Firebase 節點，也不修改原版 UI／服務／計分／規則。原版與 TV 同帳號都會收到 canonical public 更新，並使用現有 revision CAS 和 requestId 回執保護並行操作；本次不宣稱提供排他的跨裝置控制租約。

## 身分與資料

- 手機沿用 golden-poker-7pk 的具名 Firebase Google 登入及原正式資料庫。既有帳號載入由 RTDB 訂閱完成，沒有必要的額外 Apps Script load；新帳號仍由原後端建立 500 分。
- 所有發牌、加注、猜大小、收分、每日領分都由 CloudGameService 發送動作到既有後端。前端沒有 reduceAction、本機得分 fallback、分數匯入或重設功能。
- 正式版本機保存的只有配對、畫面序號、底注／模式偏好；使用獨立 7pk-tv-cloud-session key，不讀試玩存檔。待確認 command 仍沿用正式服務的 7pk-cloud-pending key，轉回原版能繼續確認。
- TV 仍使用已授權的獨立 golden-7pk-tv-preview 雲端中繼。名稱雖含 preview，該專案僅作顯示通道；正式帳戶及授權權威不遷入。
- 配對 TV 是使用者掃碼選定的顯示器，並不是玩家或計分權威。只收到目前積分、底注、總押、待收分、公開牌面及顯示／音效設定；不傳 UID、姓名、Google token、receipts、牌堆或未翻暗牌。TV 沒有送出計分動作的介面。
- 中繼訊息可由已配對手機寫入，因此 TV 畫面本身不是可驗證的交易憑據；帳務、排行和實際分數只認原後端。即使修改顯示訊息也不能改正式帳戶。

## 故障與額度

- 手機確認雲端前不顯示虛構 500 分，不允許下注。
- 雲端操作逾時保留原 command；「確認上次操作」重送同 requestId，禁止在待確認時發起新下注。TV 畫面 ACK 與雲端交易回執是兩件事，前者不會觸發扣分。
- 雲端斷線／維護／配額暫停鎖住計分按鈕，TV 顯示通知。保留既有 owner scope 五分鐘 quota guard，不自動重試計分 POST。
- 預覽碼與正式碼的控制網址不同，互相拒絕。LINE 外開、登入後自動接續、三分鐘 QR 過期換碼、四小時房間上限沿用已驗證通道。
- 每日獎勵沿用原後端台灣日期與 150 分規則；排行榜只讀官方投影，僅開啟時訂閱。開發者在線狀態沿用既有權限。

## 發布及驗證邊界

正式網址：
- https://vincenttuan.github.io/golden-poker-7pk/tv.html
- https://vincenttuan.github.io/golden-poker-7pk/tv_control.html

首頁／大廳／三遊戲導覽沒有新增入口，頁面 noindex/nofollow/noarchive；知道網址仍可開啟，並非私人網址。TV 不要求 Google 登入，手機仍需登入。

本地以合成帳戶和既有 planAction 測試完整發牌、加注、比倍、收分、每日獎勵，以及 HTTP 回覆遺失、去重、跨裝置狀態、帳號切換和畫面白名單。線上只驗證既有 Google 恢復、正式存檔讀取、QR 配對、畫面和排行榜；不操作真人發牌、領分、比倍、收分或轉點。不新增 scope、trigger、帳戶規則或後端部署。

## 上線驗收紀錄

2026-12-18：187 項本地測試通過。正式 IAB 使用既有 Google 身分讀取成功，手機與 TV 同為 600／總押 20／得分 0／局數 3；排行榜 6 位與開發者在線狀態正常，手機可控制 TV 口訣。返回原版仍為 v2.1.3、積分 600／得分 0，TV 回到新 QR 等待配對。兩頁 console error/warn 0。未發牌、加注、猜大小、收分、每日領分或轉點。實體手機／HDMI 畫面及真實計分操作仍由使用者試用。
