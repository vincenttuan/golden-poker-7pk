> 2026-12-18：正式 v1.0.0 採不修改既有後端的手機雲端操作介面，實際部署與信任邊界請看 [PRODUCTION.md](PRODUCTION.md)。以下保留原先伺服器控制租約的規劃紀錄，並非本次已部署功能。

# 7PK 電視＋手機架構 v1

決策日期：2026-12-18（台北）。狀態：**架構與純函式原型完成，正式功能尚未啟用**。

操作體驗追加規格見 [55 吋電視、雙方向控制台、音效與震動](EXPERIENCE.md)。

本輪新增本目錄，不修改正式頁面、Apps Script 部署、Firebase Auth provider、安全規則、玩家資料或轉帳草稿。`protocol.js` 的 `enabled:false` 是架構階段標記，尚無正式程式讀取它。不能把本機測試通過當成雲端配對已完成。

## 1. 使用者流程

1. 筆電開啟 `tv.html`，用 HDMI 接電視。直接顯示 QR Code、六位配對編號及「等待手機連線」；**不顯示 Google 登入、不建立玩家存檔、不發初始積分**。
2. 手機開啟 `tv_control.html`，沿用目前三遊戲共用 Google 登入；已登入不再登入。可用頁面內相機，或手機相機直接掃電視 QR Code。
3. 手機顯示與電視相同的配對編號，使用者按「確認連接此電視」。只有掃描、不確認，不能授權。
4. 後端驗證手機身分、配對挑戰與期限，建立單一控制權。電視自動顯示該玩家牌局；手機提示橫向操作。
5. 手機按「結束電視模式」，後端撤銷授權；電視清空牌面與積分，回待配對畫面。手機 Google 登入仍保留。

電視的「全螢幕／開聲音」可能需要瀏覽器使用者手勢。這與 Google 登入無關；預設先靜音並使用可用視窗，不能保證首次載入自動進入全螢幕或自動播放音效。

## 2. 系統分工

```mermaid
flowchart LR
  TV[筆電 tv.html<br/>匿名裝置身分・只顯示] -->|HDMI| SCREEN[非觸控電視]
  TV -->|顯示一次性 QR| PHONE[手機 tv_control.html<br/>Google 登入・掃碼・按鍵]
  PHONE -->|確認配對／遊戲動作| GAS[既有 7PK Apps Script<br/>身分驗證・控制權檢查・原子提交]
  TV -->|建立配對挑戰<br/>不能執行遊戲動作| GAS
  GAS -->|ETag CAS| DB[(既有獨立 7PK RTDB)]
  DB -->|玩家自己的 public／回執| PHONE
  DB -->|授權後唯讀 tvDisplay| TV
```

手機直接向可信任後端送一次動作；不先傳電視再由電視送一次。兩端均不計分。電視不能呼叫發牌、收分、每日獎勵、轉帳或管理介面。

維持 `golden-7pk-vincenttuan` 的既有資料庫和 Apps Script URL，不新增一份餘額，也不建立第四個 Firebase 專案。第一版一位玩家一個有效電視模式、一台電視一支有效控制手機。

## 3. 身分與權限

|角色|登入方式|可讀取|可寫入／操作|
|---|---|---|---|
|手機玩家|既有具名 app `golden-poker-7pk` 的 Google 身分|自己的 public、自己的配對及控制狀態|經後端配對與遊戲動作；不能直接寫積分|
|電視裝置|獨立具名 app `golden-poker-7pk-tv-device-v1` 的 Firebase Anonymous Auth，自動執行|自己的裝置連線資訊；有效授權下的 `tvDisplay`|自己的受限 presence；向專用配對 API 建立／更新挑戰；不能改授權|
|後端|既有服務執行身分|驗證所需私有資料|寫入配對、控制權、牌局、受限顯示投影與回執|

電視使用 `browserSessionPersistence`，不呼叫共用 `createArcadeAuth`，不遷移玩家登入，不連結匿名身分到玩家帳號，也不呼叫 `signOutAll`。獨立 app name 避免在同一筆電登出或覆蓋原有玩家 session。匿名身分只是裝置識別，不等於獲得讀牌權。

手機沿用既有 Google 登入、LINE 外部瀏覽器導引及配額 guard。電視收到的只能是顯示資料，不含 Google ID/access/refresh token、controller secret、帳戶 receipts、稽核紀錄、牌堆或未翻暗牌。

Anonymous Auth 目前未因本任務啟用。正式接線時需設定 provider，並先驗收匿名帳戶不能通過目前的 Google 玩家驗證。**不能因啟用匿名 provider 而放寬既有 accounts.public、排行榜或計分 API。**

## 4. 配對協定

QR 格式由 `protocol.js` 定義：

```text
https://vincenttuan.github.io/golden-poker-7pk/tv_control.html
  #v=1&pair=<128-bit pairingId>&key=<256-bit pairingToken>
```

實際網址沒有換行。QR 內的 token 是限時配對挑戰，不是 Google 憑證，也不是能讀取牌局的電視身分憑證。安全亂數須由可信任實作提供；本輪純函式僅驗證格式，不生成秘密、不驗證授權。

- 有效期預設 3 分鐘，成功授權即消耗；六位數編號保留前導 0。
- QR 網址採 fragment；手機接收後立刻 `history.replaceState` 清除。不得記入分析、錯誤日誌或存入 localStorage。fragment 仍可被同頁腳本讀到，不宣稱它本身能防竊取。
- 手機只接受固定 origin、固定路徑、固定參數，拒絕陌生網址、重複參數和任意重新導向。
- 先完成登入再開掃描器；若從手機相機進站，挑戰暫存記憶體，完成登入再繼續確認。登入流程如需整頁重新導向，失去挑戰後重掃，不把 Google token 放網址。
- 顯示裝置本身持有獨立匿名身分。拍到 QR 的人不能直接訂閱牌局；已登入手機的明確確認才觸發授權。
- 人工六位碼是備援輸入，必須經後端限流查找，禁止客戶端列出全體配對碼。規劃每 Google UID 五分鐘最多 5 次錯誤嘗試，搭配挑戰／裝置限制與全域負載上限；不能只靠前端按鈕限速。
- 限流計數不得為每個未驗證垃圾請求建立資料；先驗證身分，使用有界計數器。全域啟用上限與精確呼叫成本在後端接線測試中定案。
- 碼過期停止使用，不自動每幾秒呼叫 Apps Script。可規劃手機「更新電視配對碼」只通知仍在線的電視建立新挑戰，再掃新碼；舊碼不能直接變成授權。

```mermaid
sequenceDiagram
  participant T as 電視頁面
  participant P as 手機
  participant B as 7PK 後端
  participant D as RTDB
  T->>B: pair.create（匿名裝置 token）
  B->>D: 有界建立挑戰與短碼索引
  B-->>T: QR + 比對編號 + expiresAt
  P->>P: Google 登入、掃碼、比對、確認
  P->>B: pair.claim（Google token + 挑戰 + requestId）
  B->>D: 挑戰 CAS 保留 claimant/requestId
  B->>D: 帳戶 CAS：控制權 + tvDisplay
  B->>D: 發布裝置指向；完成挑戰
  B-->>P: 控制 session 與確認結果
  D-->>T: 綁定資訊與受限 tvDisplay
  P->>B: game.execute（原 command + 控制證明）
  B->>D: 同一帳戶 CAS：計分 + 回執 + tvDisplay
  D-->>P: public 與回執
  D-->>T: tvDisplay
```

## 5. 資料配置與權威來源

所有下列新節點都尚未建立在正式庫。禁止任何 client 寫入配對權限、控制權或顯示投影。

```text
/tvPairings/{pairingId}              後端私有挑戰／claim requestId／過期時間
/tvPairingCodes/{sixDigitCode}       後端私有短碼索引；CAS 保留，避免碰撞
/tvDeviceBindings/{anonymousUid}    裝置唯讀：playerUid/sessionId/version/expiresAt
/tvPresence/{anonymousUid}/{slot}   僅自己可寫在線狀態，不能帶餘額／權限
/accounts/{playerUid}/
  game                             既有私有牌局，保留
  public                           既有玩家投影及回執，讀權不變
  tvControlVersion                 永不倒退的控制權版本
  tvControl                        後端私有：sessionId/tvUid/controllerHash/
                                   status/version/expiresAt/hardExpiresAt
  tvDisplay                        新增電視資料白名單，與 game 同次 CAS
```

`tvDisplay` 原型在 `display-view.js`。採既有 `safeView` 的暗牌遮罩，再以更小白名單輸出。它不含玩家帳號資料及 receipts。狀態不存在、撤銷或過期回 null。函式只負責序列化；不能代替 Firebase Rules。

第一版不用每個電視複製一份牌局，不用額外轉播 POST，不讓手機把自行計算的牌面寫給電視。遊戲、每日獎勵及未來其他合法餘額寫入者都必須在原 account CAS 同步重建 tvDisplay；未完成所有寫入者盤點前不能啟用。未發布轉帳功能不在本次範圍。

## 6. 原子性與單一控制權

配對涉及不同節點，不宣稱整個流程是一筆跨節點交易：

1. 挑戰以 ETag CAS 從 waiting 轉 claiming，固定 `playerUid`、`requestId`、預期 controlVersion 與不可變參數。競爭者不能替換 claimant。
2. 同一 `/accounts/{uid}` CAS 寫入 tvControl、遞增 tvControlVersion 與 tvDisplay。若既有有效控制權，回傳「需要接手確認」，不能靜默覆蓋。
3. 再發布裝置指向與 paired 狀態；指向也需版本 CAS，不得 blind PATCH。失敗可由同 requestId 修復，不能重新授權已撤銷或被新版取代的 session。
4. 若先寫入帳戶、後續發布失敗，畫面保持等待／未確認；手機以原 requestId 查回結果。任何孤立資料不得繞過雙向授權檢查。
5. 結束／接手先在 canonical account 遞增版本並撤銷舊 lease，再清理指向。舊指向即使尚未清理也不能讓舊電視繼續讀取。

TV 操作沿用原 command 的 action/payload/revision/requestId，新增獨立 transport control context `{sessionId, version, proof}`。proof 的 hash 存於 tvControl；原文只保留控制手機 sessionStorage，不能給電視或記錄於日誌。Google token 仍每筆經既有 Google lookup 驗證。

控制權檢查放進既有 account GET/CAS 重試迴圈，不能只在 API 開頭查一次。遇 412 必須讀新帳戶並重驗控制權；接手後晚到的舊請求不能再執行。原 command 去重與版本檢查繼續保留，新 transport 不得把舊回執當新動作。已提交命令即使之後解除配對也不回滾；Google 本人可以查詢舊回執，但不能憑舊 proof 發起新動作。

同帳號在一般 `index.html` 開啟時，如電視控制權有效，仍可查看自己的資料，但新計分動作回「正在使用電視模式」。須按「返回一般遊戲／接手」並經後端確認，不能讓省略 control context 繞過限制。租約到期可恢復一般模式，不重設分數或牌局。

## 7. Firebase Rules 驗收要求

正式規則保持預設拒絕，新權限只加在指定最小路徑，不開放 `/accounts/{uid}` 父層讀取。

匿名電視讀取 `/accounts/{playerUid}/tvDisplay` 必須同時符合：

- provider 是 anonymous；auth.uid 等於 canonical tvControl.tvUid。
- tvDeviceBindings 指向同一 playerUid/sessionId/controlVersion；canonical tvControl 也相符且 active。
- 伺服器 `now` 未超過 idle／hard expiresAt，且 tvDisplay 的 session/version 對應目前授權。
- 任何未配對、其他匿名裝置、舊 session、舊版本或已撤銷授權均拒絕。

配對中繼資料只按權限讀單一裝置；根集合不可列舉。presence 只反映連線，不是授權來源。不得信任 client 時鐘、client 傳來的 playerUid 或 presence 宣稱已在線。

規則期限不能收回裝置已經看到的資訊，也不能只靠時間流逝期待畫面立刻收到事件。電視需監聽授權變更及讀取錯誤，另外設本地到期遮罩；清除已顯示的牌面／積分。安全規則才是後續讀取的權限邊界，本地計時器只是畫面處理。

## 8. 連線、期限與費用

- 待配對 3 分鐘；已配對閒置期限預設 30 分鐘，最長 4 小時。有效遊戲動作可在同次 CAS 續閒置期限，不能超過硬期限。這些是產品初始設定，不是 Google token 期限。
- 兩端以 Firebase 即時訂閱更新，不輪詢 Apps Script；heartbeat／presence 如需要只用受限 RTDB。一般新動作的目標是**不因電視模式增加 URLFetch 次數**，接線後必須以計數測試證明，現在不宣稱已達成。
- 配對建立、授權、接手、撤銷會增加少量一次性身分驗證與 CAS 成本；需逐路徑量測，不宣稱整套功能零額度。Firebase 連線與下載量仍存在。
- 既有 resource-exhausted/google-urlfetch-daily/owner 暫緩契約保留。已提交成功＋quota 仍是成功；未知結果保留同 requestId，不因手機／電視斷線換新 ID 重送。
- 用 `.info/connected`、onDisconnect 與 connection generation 處理連線狀態。斷線不是即時可知；停用操作並顯示最後同步時間，不把「在線」當可靠的即時操作者證明。
- 手機切到背景後不得自動重送按鍵；回前景先確認權威狀態及待確認操作，再開放按鈕。電視恢復網路可在原授權仍有效時恢復觀看。
- 沒有新 trigger、定時 Apps Script、WebRTC、投屏串流或付費後端要求。過期資料的有界清理在人工維護／新建挑戰時處理；不得以每筆請求掃描整庫。

## 9. 實作模組邊界

|模組|本輪狀態|後續責任|
|---|---|---|
|architecture/tv/protocol.js|已建立、預設停用|設定、嚴格 QR 格式、人工碼格式|
|architecture/tv/display-view.js|已建立、純函式原型|建立電視資料白名單，不自行連線|
|architecture/tv/architecture.test.mjs|已建立|網址拒絕案例、資料隔離、過期與遮牌測試|
|dist/tv.html + tv/boot.js|待製作|自動匿名裝置身分、待配對、電視牌桌|
|dist/tv_control.html + tv/control-ui.js|待製作|共用 Google 登入、相機掃描、橫向按鍵|
|dist/tv/pairing-client.js|待製作|有界 HTTP、原 requestId 恢復、quota guard|
|dist/tv/display-client.js|待製作|唯讀訂閱、授權／版本檢查、過期清屏|
|server/tv-pairing.js|待製作|匿名裝置驗證、挑戰、限流、配對 saga|
|server/tv-control.js|待製作|canonical 單一控制權、接手、撤銷、同 CAS 檢查|
|database.rules.json 新路徑|待 emulator 驗收|精確讀權、禁止 client 權限／積分寫入|

配對 API 為獨立版本的 router：`pair.create`、`pair.inspect`、`pair.claim`、`pair.status`、`pair.refresh`、`control.takeover`、`control.release`、`game.execute`。這些名稱目前不是正式端點。匿名角色僅可用自有裝置的建立／狀態操作；所有玩家授權與遊戲動作須 Google 身分。舊 backend 對新格式拒絕時要清楚提示未啟用，不回退本機計分或公開讀取。

## 10. 接線及上線順序

1. 本輪：確認架構、純函式測試及手機／電視分工；不啟用正式權限。
2. 製作兩頁 UI 與隔離模擬流程：掃碼／手動碼、橫向按鍵、斷線與接手提示。
3. 純記憶體實作配對／控制權；驗證併發 claim、延遲提交、回覆遺失、過期、接手與重送。
4. RTDB Emulator 驗證匿名讀權、撤銷、跨帳號拒絕、直接改分拒絕，以及普通遊戲原有規則回歸。
5. 整合 account CAS、投影與所有合法寫入者；測試 URLFetch 呼叫預算，確認不重新引入高頻 POST。
6. 最後才設定匿名 provider、部署規則與後端、發布正式兩頁；執行少量合成雲端驗收，不以真玩家下注測試。

第一版不擴充三遊戲電視共用模式、不修改小瑪莉／5PK、不啟用轉帳、不變更發牌規則。後續若擴充，可沿用 display/controller 的角色契約。

## 11. 本機驗證

```powershell
node --test architecture/tv/architecture.test.mjs
```

這組測試沒有網路、Firebase SDK 或 Apps Script 呼叫；不會讀寫玩家資料。通過項目僅代表純函式契約有效，不能代替後續 emulator、雲端 CAS 或真手機相機相容性驗收。

參考：[Firebase 匿名裝置身分](https://firebase.google.com/docs/auth/web/anonymous-auth)、[登入持續性](https://firebase.google.com/docs/auth/web/auth-state-persistence)、[RTDB 規則條件](https://firebase.google.com/docs/database/security/rules-conditions)、[即時連線與 onDisconnect](https://firebase.google.com/docs/database/web/offline-capabilities)、[跨裝置授權與 QR 確認](https://www.rfc-editor.org/rfc/rfc8628.html)。這是遊戲自己的受限配對協定，不宣稱直接實作 Google OAuth Device Grant。
