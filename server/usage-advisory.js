// 每次 HTTP 獨立收集實際外連時間；編輯器診斷不啟用玩家計數。
let playerUsageEvents=null;
let playerQuotaExhausted=false;
function beginPlayerUsage(){playerUsageEvents=[];playerQuotaExhausted=false;}
function trackPlayerQuotaExhaustion(){if(playerUsageEvents!==null)playerQuotaExhausted=true;}
function trackPlayerFetch(){
  if(!playerUsageEvents)return;
  const at=Date.now(),last=playerUsageEvents[playerUsageEvents.length-1];
  if(last?.at===at)last.count++;else playerUsageEvents.push({at,count:1});
}
function usageUnavailable(){return {schemaVersion:1,status:'unavailable'};}
function safeUsageReport(value){
  // 只回傳契約欄位，Google subject 與 Library 例外內容不得流入玩家回覆。
  if(value?.schemaVersion!==1||value.status!=='ok'||value.windowMs!==86400000||value.limit!==1000||
    !Number.isSafeInteger(value.count)||value.count<0||value.count>1000||value.warning!==(value.count===1000)||
    value.isLowerBound!==value.warning||!Number.isSafeInteger(value.asOf)||value.asOf<0||
    !(value.nextExpiryAt===null||Number.isSafeInteger(value.nextExpiryAt)&&value.nextExpiryAt>value.asOf)||
    (value.count===0)!==(value.nextExpiryAt===null)||
    (value.warning?value.warningClearsAt!==value.nextExpiryAt:value.warningClearsAt!==null))return usageUnavailable();
  const {schemaVersion,status,windowMs,limit,count,isLowerBound,warning,asOf,nextExpiryAt,warningClearsAt}=value;
  return {schemaVersion,status,windowMs,limit,count,isLowerBound,warning,asOf,nextExpiryAt,warningClearsAt};
}
function finishPlayerUsage(googleSubject){
  const events=playerUsageEvents,quotaExhausted=playerQuotaExhausted;playerUsageEvents=null;playerQuotaExhausted=false;
  try{
    if(!events?.length||typeof ArcadeUsage==='undefined')return usageUnavailable();
    const subject=typeof googleSubject==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(googleSubject)?googleSubject:null;
    // 單次報告、不重試、不持有遊戲鎖；失敗不改變既有計分結果。
    const report=ArcadeUsage.recordUsage({gameId:'golden-poker-7pk',googleSubject:subject,events,quotaExhausted});
    // 未驗證身分僅累計站點總量，不能收到匿名共用的個人門檻或監控統計。
    return subject===null?usageUnavailable():safeUsageReport(report);
  }catch{return usageUnavailable();}
}

// 另一路診斷只用隔離總量；共同窗口填入 runId 後，7PK 最後加 100。
function verifyQuotaMonitorIntegrationRuntime(runId=''){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(runId))throw new Error('尚未設定監控共同診斷 runId，請勿執行。');
  const attempts=quotaFetchAttempts;
  ArcadeUsage.recordDiagnosticQuota({runId,gameId:'golden-poker-7pk',events:[{at:Date.now(),count:100}]});
  const summary=ArcadeUsage.getDiagnosticQuotaSummary({runId});
  if(quotaFetchAttempts!==attempts||summary?.schemaVersion!==1||summary.status!=='ok'||summary.recordedTotal!==1000||summary.actualRemaining!==null||summary.referenceRemaining!==null||summary.completeWindow!==false||
    !['small-mary','golden-poker-5pk','golden-poker-7pk'].every((id,i)=>summary.games?.find(g=>g.gameId===id)?.recorded===[600,300,100][i]))throw new Error('共用總量診斷未通過，請停止，不要重跑。');
  const result={verified:true,quotaMonitorVersion:1,recordedDiagnosticAttempts:100,combined:1000,urlFetchCalls:0,playerDataModified:false};
  console.log(JSON.stringify(result));return result;
}

// 僅編輯器執行一次；由整合窗口填入共同 runId。只寫 Library 的診斷命名空間。
function verifyUsageIntegrationRuntime(runId='usage-integration-20261218-1750-v1'){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(runId))throw new Error('尚未設定共同診斷 runId，請勿執行。');
  const attempts=quotaFetchAttempts;
  const usage=safeUsageReport(ArcadeUsage.recordDiagnosticUsage({gameId:'golden-poker-7pk',runId,events:[{at:Date.now(),count:100}]}));
  if(quotaFetchAttempts!==attempts||usage.status!=='ok'||usage.count!==1000||!usage.warning||!usage.isLowerBound)throw new Error('共用計數診斷未通過，請停止，不要重跑。');
  const result={verified:true,usageVersion:1,recordedDiagnosticAttempts:100,combinedAtLeast:1000,urlFetchCalls:0,playerDataModified:false};
  console.log(JSON.stringify(result));return result;
}
