// 擁有者可於編輯器執行的純記憶體驗收；不讀寫 Properties/Cache/RTDB，無 UrlFetch。
function verifyQuotaRuntime(){
  const bytes=Utilities.computeHmacSha256Signature('7pk-quota-smoke','synthetic-only');
  const hex=bytes.map(b=>((b+256)%256).toString(16).padStart(2,'0')).join('');
  if(hex!=='fb6d025b21df7e41f276ed2f3d1fa97ab7dbe67b77901d10d0dccfabc42b6b5a')throw new Error('HMAC runtime mismatch');
  if(!sameProjection({b:2,a:1,empty:[]},{a:1,b:2})||sameProjection({credits:500},{credits:501}))throw new Error('Projection comparison mismatch');
  for(const message of ['Service invoked too many times: urlfetch.','單日叫用下列服務的次數過多：urlfetch。','单日调用下列服务的次数过多：urlfetch。'])if(!isDailyUrlFetchError(new Error(message)))throw new Error('Daily quota policy mismatch');
  for(const message of ['Service invoked too many times in a short time: urlfetch.','短時間內叫用下列服務的次數過多：urlfetch。','單日叫用下列服務的次數過多：properties。'])if(isDailyUrlFetchError(new Error(message)))throw new Error('False daily quota signal');
  const quota=quotaSignal(300000);if(quota.code!=='resource-exhausted'||quota.reason!=='google-urlfetch-daily'||quota.scope!=='owner'||quota.retryAfterMs!==300000)throw new Error('Quota contract mismatch');
  const now=Date.now(),record=initializeRecord(now);record.monitor=initializeMonitor(record,now,false);
  const command={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'random'},revision:0,requestId:Utilities.getUuid()};
  const next=planAction(record,command,{now,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1}).record;
  const view=safeView(next),projection=monitorProjection(next,{uid:'synthetic-only',displayName:'Synthetic'});
  if(view.credits!==490||view.hand[1]!==null||view.deck!==undefined||projection.audit.headRevision!==1||projection.summary.sources.unexplained!==0)throw new Error('Synthetic state mismatch');
  if(!planAction(next,command,{now}).duplicate||next.game.credits!==490)throw new Error('Replay safety mismatch');
  const result={verified:true,externalCalls:0,propertiesCalls:0,playerDataModified:false,hmac:true,projectionEquality:true,typedQuota:true,replay:true};
  console.log(JSON.stringify(result));return result;
}
