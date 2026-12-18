// 每次 HTTP 獨立收集實際外連時間；編輯器診斷不啟用玩家計數。
let playerUsageEvents=null;
function beginPlayerUsage(){playerUsageEvents=[];}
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
  const events=playerUsageEvents;playerUsageEvents=null;
  try{
    if(typeof googleSubject!=='string'||!googleSubject||googleSubject.length>256||!events?.length||typeof ArcadeUsage==='undefined')return usageUnavailable();
    // 單次報告、不重試、不持有遊戲鎖；失敗不改變既有計分結果。
    return safeUsageReport(ArcadeUsage.recordUsage({gameId:'golden-poker-7pk',googleSubject,events}));
  }catch{return usageUnavailable();}
}
