const DATABASE_URL='https://golden-7pk-vincenttuan-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_API_KEY='AIzaSyDejJwGUXBzBfBXppNJFIMI1yGv_LrYvlk';
const PROJECT_ID='golden-7pk-vincenttuan';
let drawSecret;
function jsonResponse(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function databaseRequest(path,method='get',value,etag){
  const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
  // RTDB PATCH 不支援要求 ETag；帳戶與投影仍使用 GET/PUT 的 CAS。
  if(method!=='patch')headers['X-Firebase-ETag']='true';
  if(etag!==undefined)headers['if-match']=etag;
  const response=quotaAwareFetch(DATABASE_URL+path+'.json',{method,headers,contentType:'application/json',muteHttpExceptions:true,...(value===undefined?{}:{payload:JSON.stringify(value)})});
  const code=response.getResponseCode();
  if(code===412)return {conflict:true};
  if(code!==200)throw new GameError('unavailable','雲端暫時忙碌，請重試同一操作。');
  const h=response.getAllHeaders(),key=Object.keys(h).find(k=>k.toLowerCase()==='etag');
  return {value:JSON.parse(response.getContentText()),etag:key?h[key]:undefined};
}
function precheckPlayerToken(idToken){
  // 未驗證 claims 只用來提前拒絕，絕不據此授權或略過 Google 查核。
  if(typeof idToken!=='string'||idToken.length>10000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken))throw new GameError('unauthenticated','請重新登入 Google。');
  let claims;try{claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(idToken.split('.')[1])).getDataAsString());}catch{throw new GameError('unauthenticated','登入格式不正確。');}
  if(!claims||typeof claims!=='object'||Array.isArray(claims)||claims.aud!==PROJECT_ID||claims.iss!=='https://securetoken.google.com/'+PROJECT_ID||typeof claims.sub!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(claims.sub)||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||!Number.isFinite(claims.auth_time)||claims.auth_time<0||!Number.isFinite(claims.iat)||claims.iat>Date.now()/1000+60||claims.firebase?.sign_in_provider!=='google.com')throw new GameError('unauthenticated','登入來源不正確或已過期。');
  return claims;
}
function verifyPlayer(idToken){
  const claims=precheckPlayerToken(idToken);
  const response=quotaAwareFetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+FIREBASE_API_KEY,{method:'post',contentType:'application/json',payload:JSON.stringify({idToken}),muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw new GameError('unauthenticated','Google 登入已失效，請重新登入。');
  const user=JSON.parse(response.getContentText()).users?.[0];
  if(!user||user.disabled||!user.emailVerified||!user.providerUserInfo?.some(p=>p.providerId==='google.com')||!/^[A-Za-z0-9_-]{1,128}$/.test(user.localId))throw new GameError('unauthenticated','請使用已驗證的 Google 帳號。');
  if(claims.aud!==PROJECT_ID||claims.iss!=='https://securetoken.google.com/'+PROJECT_ID||claims.sub!==user.localId||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||!Number.isFinite(claims.auth_time)||claims.auth_time<Number(user.validSince||0)||claims.iat>Date.now()/1000+60||claims.firebase?.sign_in_provider!=='google.com')throw new GameError('unauthenticated','登入來源不正確。');
  const developer=user.email==='vincenttuan@gmail.com'&&user.providerUserInfo.some(p=>p.providerId==='google.com'&&p.email===user.email);
  return {developer,uid:user.localId,displayName:user.displayName,photoURL:user.photoUrl,googleSubject:user.providerUserInfo.find(p=>p.providerId==='google.com')?.rawId};
}
function serverRandom(max){
  const secret=drawSecret||(drawSecret=PropertiesService.getScriptProperties().getProperty('DRAW_SECRET'));
  if(!secret)throw new GameError('unavailable','後端尚未初始化。');
  const limit=Math.floor(4294967296/max)*max;let value;
  do{const bytes=Utilities.computeHmacSha256Signature(Utilities.getUuid()+':'+Utilities.getUuid(),secret);value=bytes.slice(0,4).reduce((n,b)=>n*256+((b+256)%256),0);}while(value>=limit);
  return value%max;
}
function serverDeck(){const d=Array.from({length:54},(_,i)=>i);for(let i=53;i>0;i--){const j=serverRandom(i+1);[d[i],d[j]]=[d[j],d[i]];}return d;}
function publicDealTerms(credits,policy){
 return {bp:policy.bp,revision:policy.revision,tier:challengeTiers.filter(([low])=>credits>=low).length};
}
function publicDeal(s,p,uid,command){
 const policy=challengePolicy(s.credits,p,null,{uid,revision:s.revision,requestId:command.requestId});
 const selected=chooseServerDeal({credits:s.credits,mode:p.mode,policy,deck:serverDeck,formula:()=>serverRandom(2)+1,roll:max=>serverRandom(max)});
 if(policy)selected.terms=publicDealTerms(s.credits,policy);
 return selected;
}
function doPost(event){
  let response,googleSubject;beginPlayerUsage();
  try{
    const body=event?.postData?.contents||'';
    if(body.length>12000)throw new GameError('invalid-argument','請求過大。');
    let payload;try{payload=JSON.parse(body);}catch{throw new GameError('invalid-argument','請求格式錯誤。');}
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(k=>!['idToken','command'].includes(k)))throw new GameError('invalid-argument','請求格式錯誤。');
    const admin=['setRates','syncRates'].includes(payload.command?.action);
    const command=admin?validateRateAdmin(payload.command):validateCommand(payload.command);
    if(PropertiesService.getScriptProperties().getProperty('GAME_ENABLED')!=='true')throw new GameError('maintenance','安全升級中，請稍後再試。');
    beginFetchRequest();
    const verified=verifyPlayer(payload.idToken),{googleSubject:subject,developer,...player}=verified,uid=player.uid;googleSubject=subject;
    if(admin){
      const data=manageRates(command,developer);
      response={ok:true,requestId:command.requestId,data};
    }else{
    const store={read:id=>databaseRequest('/accounts/'+id),
      compareAndSet:(id,etag,value)=>{if(!etag)throw new GameError('unavailable','無法確認存檔版本。');return !databaseRequest('/accounts/'+id,'put',value,etag).conflict;}};
    let selectedDeal,card,committedRecord;
    const env={now:Date.now(),onRecord:record=>{committedRecord=record;},selectDeal:(s,p)=>selectedDeal||(selectedDeal=publicDeal(s,p,uid,command)),card:()=>card??(card=serverRandom(52))};
    const state=applyCommand(store,uid,command,env);
    // The private account commits first, so realtime game acknowledgement does
    // not wait for the ranking projection. A projection failure never rolls back a hand.
    try{publishLeaderboard(projectionStore('/leaderboard'),player,state);}catch(e){console.warn('Ranking projection deferred; next action repairs it.');}
    try{publishMonitor(monitorStore(),player,committedRecord);}catch(e){console.warn('Monitoring projection deferred; canonical account audit retained.');}
    response={ok:true,requestId:command.requestId,state,...(fetchQuotaUntil>Date.now()?{quota:quotaDetails()}:{})};
    }
  }catch(error){response={ok:false,error:{code:error instanceof GameError?error.code:'unavailable',message:error instanceof GameError?error.message:'連線暫時異常，請重試原操作。',...(error.reason==='google-urlfetch-daily'?{reason:error.reason,scope:error.scope,retryAfterMs:error.retryAfterMs}:{})}};}
  finally{const usage=finishPlayerUsage(googleSubject);if(response)response.usage=usage;}
  return jsonResponse(response);
}
function doGet(){return jsonResponse({service:'golden-7pk-secure-game',version:2,monitorSchemaVersion:1,quotaVersion:1,usageVersion:1,quotaMonitorVersion:1,backendRevision:11,challengeVersion:2});}
function monitorStore(){const stores={auditEvents:projectionStore('/auditEvents'),monitorPlayers:projectionStore('/monitorPlayers')};return {read:(path,uid)=>stores[path].read(uid),compareAndSet:(path,uid,etag,value)=>stores[path].compareAndSet(uid,etag,value)};}
function initializeMonitoring(){
  // 僅由專案擁有者在 Apps Script 編輯器執行；不開放 HTTP 管理命令。
  const accounts=databaseRequest('/accounts').value||{},ranking=databaseRequest('/leaderboard').value||{};
  let initialized=0;
  for(const uid of Object.keys(accounts)){
    let record;
    for(let attempt=0;attempt<3;attempt++){
      const snapshot=databaseRequest('/accounts/'+uid);record=snapshot.value;
      if(!record)break;
      if(record.monitor)break;
      if(!validSaved(storedGame(record.game)))throw new Error('Invalid account; initialization stopped');
      const next={...record,monitor:initializeMonitor(record,Date.now(),true)};
      if(!databaseRequest('/accounts/'+uid,'put',next,snapshot.etag).conflict){record=next;break;}
      record=null;
    }
    if(!record?.monitor)throw new Error('Concurrent account update; retry initialization');
    const identity=ranking[uid]||{};
    publishMonitor(monitorStore(),{uid,displayName:identity.name||'玩家',photoURL:identity.photoURL},record);initialized++;
  }
  const status=databaseRequest('/serviceStatus').value||{};
  databaseRequest('/serviceStatus','patch',{monitorEnabled:true,monitorSchemaVersion:1,monitorCapabilities:{grants:false,moderation:false,transfers:false},monitorHistoryLimit:32});
  console.log(JSON.stringify({monitorEnabled:true,initialized,historyLimit:32,gameEnabled:status.gameEnabled}));
}
function verifyMonitoringRuntime(){
  const policy=challengePolicy(2000000000,{challenge:'tier-v1',rateRevision:0,seenBp:8000},defaultRates);
  let record=initializeRecord(Date.now());record.game.credits=policy.rampEnd;
  record.monitor=initializeMonitor(record,Date.now(),false);
  const command={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'formula',challenge:'tier-v1'},revision:0,requestId:Utilities.getUuid()};
  let now=Date.now();
  record=planAction(record,command,{now,selectDeal:s=>({...chooseServerDeal({credits:s.credits,mode:'formula',policy,deck:serverDeck,formula:()=>2,roll:()=>0}),terms:publicDealTerms(s.credits,policy)})}).record;
  for(let i=0;i<3;i++)record=planAction(record,{...command,action:'advance',payload:{raise:false},revision:record.revision,requestId:Utilities.getUuid()},{now:now+=1000}).record;
  const projection=monitorProjection(record,{uid:'runtime-only',displayName:'Runtime'}),view=safeView(record);
  if(view.dealTerms?.bp!==8000||record.game.win!==0||projection.audit.headRevision!==4||projection.summary.sources.unexplained!==0||view.dealControl!==undefined||view.monitor!==undefined)throw new Error('Monitoring runtime check failed');
  console.log(JSON.stringify({verified:true,monitorAudit:true,privateDealControl:true,formulaPreserved:record.game.hand[4]===formulaTarget(record.game.hand[0],2),playerDataModified:false}));
}
function verifyChallengeRuntime(){
  // 只使用合成牌局，不讀玩家帳戶、不呼叫 UrlFetch。
  if(challengePolicy(20000000,{rateRevision:0,seenBp:1250},defaultRates).bp!==1250)throw new Error('Unified policy mismatch');
  if(challengeRate(30000000,[20,40,60,80])!==3000)throw new Error('Custom settings mismatch');
  const checks=[[9999999,0],[10000000,1000],[30000000,1500],[50000000,2000],[125000000,3500],[200000000,5000],[1100000000,6500],[2000000000,8000],[Number.MAX_SAFE_INTEGER,8000]];
  for(const [credits,rate] of checks)if(challengeRate(credits)!==rate)throw new Error('Challenge curve mismatch');
  verifyMonitoringRuntime();
  console.log(JSON.stringify({verified:true,challengeVersion:2,checks:checks.length,unified:true,customCurves:true,playerDataModified:false}));
}
function setupBackend(){
  const p=PropertiesService.getScriptProperties();
  if(!p.getProperty('DRAW_SECRET'))p.setProperty('DRAW_SECRET',Utilities.getUuid()+Utilities.getUuid());
  databaseRequest('/serviceStatus');console.log('後端初始化完成。');
}
function verifyTransferAccountingRuntime(){
  // 純合成帳戶驗證；不讀寫任何玩家帳戶，也不建立獎勵或轉帳請求。
  const now=Date.now(),base=initializeRecord(now);
  base.monitor=initializeMonitor(base,now,false);
  const credited={...base,game:{...base.game,credits:600,revision:1},revision:1,updatedAt:now,
    arcadeTransfers:{incoming:{'synthetic-receipt':{amount:100}}}};
  credited.monitor=recordMonitorTransition(base,credited,{action:'transfer-in',requestId:'synthetic-in'},now);
  const debited={...credited,game:{...credited.game,credits:550,revision:2},revision:2};
  debited.monitor=recordMonitorTransition(credited,debited,{action:'transfer-out',requestId:'synthetic-out'},now);
  const next=planAction(debited,{game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'random'},revision:2,requestId:Utilities.getUuid()},
    {now:now+1000,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1}).record;
  const summary=monitorProjection(next,{uid:'runtime-only',displayName:'Runtime'}).summary;
  if(next.game.credits!==540||summary.sources.transferIn!==100||summary.sources.transferOut!==50||summary.sources.unexplained!==0||
    next.arcadeTransfers.incoming['synthetic-receipt'].amount!==100||safeView(next).arcadeTransfers!==undefined)
    throw new Error('Transfer accounting runtime failed');
  console.log(JSON.stringify({verified:true,arcadeWalletVersion:1,transferAccounting:true,permanentReceiptPreserved:true,playerDataModified:false}));
}
function enableArcadeWalletCompatibility(){
  verifyTransferAccountingRuntime();
  // 僅擁有者於新部署完成後執行：標記相容性，不開啟前端轉帳入口。
  databaseRequest('/serviceStatus','patch',{arcadeWalletVersion:1});
  console.log('Arcade wallet compatibility ready');
}
function enableBackend(){
  // Editor execution returns a /dev URL from getService().getUrl(). Only use
  // the explicitly configured, published /exec endpoint.
  const apiUrl=databaseRequest('/serviceStatus').value?.apiUrl;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(apiUrl||''))throw new Error('請先設定正式 /exec 後端網址。');
  setupBackend();PropertiesService.getScriptProperties().setProperty('GAME_ENABLED','true');
  databaseRequest('/serviceStatus','patch',{gameEnabled:true,version:1,apiUrl});
  console.log('安全遊戲已啟用。');
}
function verifyBackendRuntime(){
 setupBackend();
 const path='/backendChecks/'+Utilities.getUuid(),now=Date.now(),snapshot=databaseRequest(path),record=initializeRecord(now);
 const command={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'formula'},revision:0,requestId:Utilities.getUuid()};
 const next=planAction(record,command,{now,deck:serverDeck,formula:()=>1}).record;
 if(!snapshot.etag||databaseRequest(path,'put',next,snapshot.etag).conflict)throw new Error('Initial CAS failed');
 if(!databaseRequest(path,'put',record,snapshot.etag).conflict)throw new Error('Stale CAS accepted');
 const stored=databaseRequest(path).value,view=safeView(stored);
 if(stored.game.credits!==490||view.deck!==undefined||view.hand[1]!==null||!planAction(stored,command,{now}).duplicate)throw new Error('Safe state failed');
 let round=stored;
 for(let i=0;i<3;i++)round=planAction(round,{...command,action:'advance',payload:{raise:false},revision:round.revision,requestId:Utilities.getUuid()},{now:now+(i+1)*1000}).record;
 if(round.game.hand.length!==7||round.game.hand[4]!==formulaTarget(round.game.hand[0],1))throw new Error('Formula failed');
 const daily=planAction(record,{...command,action:'daily',payload:{}},{now}).record;
 if(daily.game.credits!==650)throw new Error('Daily failed');
 console.log(JSON.stringify({verified:true,initial:500,daily:150,hiddenCard:true,hiddenDeck:true,staleWriteRejected:true,duplicateSafe:true,formula:true}));
}
