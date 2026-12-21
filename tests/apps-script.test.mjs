import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {createHmac,randomUUID} from 'node:crypto';
import {plan as planWallet} from '../server/arcade-wallet.js';
const source=readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');
function runtime({failMonitor=false,owner=false,provider=true}={}){
 const records=new Map(),calls=[],properties=new Map([['DRAW_SECRET','test-secret'],['GAME_ENABLED','true']]);
 const cache=new Map();const c=vm.createContext({CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},console,Date,Intl,Uint32Array,JSON,Map,Set,ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k),setProperty:(k,v)=>properties.set(k,v)})},
 ScriptApp:{getOAuthToken:()=>'owner-test-token'},
 Utilities:{getUuid:randomUUID,computeHmacSha256Signature:(s,key)=>Array.from(createHmac('sha256',key).update(s).digest()),base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString()})},
 UrlFetchApp:{fetch:(url,o)=>{
  calls.push({url,options:o});let code=200,value,etag;
  if(o.method==='patch')assert.equal(o.headers['X-Firebase-ETag'],undefined,'RTDB rejects ETag headers on PATCH');
  if(url.includes('accounts:lookup')){value={users:[{localId:'alice',email:owner?'vincenttuan@gmail.com':'alice@example.test',displayName:'Alice',photoUrl:'https://lh3.googleusercontent.com/a/test',emailVerified:true,providerUserInfo:[{providerId:'google.com',email:owner&&provider?'vincenttuan@gmail.com':'alice@example.test'}]}]};}
  else{const key=new URL(url).pathname,old=records.get(key);etag=String(old?.revision||0);
   if(failMonitor&&/\/(monitorPlayers|auditEvents)\//.test(key))throw new Error('Simulated projection outage');
   if(o.method==='put'||o.method==='patch'){if(o.headers['if-match']!==undefined&&o.headers['if-match']!==etag){code=412;value=old?.value||null;}else{value=JSON.parse(o.payload);if(o.method==='patch')value={...old?.value,...value};records.set(key,{value,revision:Number(etag)+1});etag=String(Number(etag)+1);}}
   else value=old?.value||null;
  }
  return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(value),getAllHeaders:()=>({ETag:etag})};
 }}});vm.runInContext(source,c);return {c,calls,records,properties};
}
const token=(extra={})=>'e30.'+Buffer.from(JSON.stringify({aud:'golden-7pk-vincenttuan',iss:'https://securetoken.google.com/golden-7pk-vincenttuan',sub:'alice',exp:Date.now()/1000+3600,auth_time:Date.now()/1000-60,iat:Date.now()/1000,firebase:{sign_in_provider:'google.com'},...extra})).toString('base64url')+'.test';
const command=action=>({game:'7pk',rulesVersion:1,action,revision:0,payload:action==='deal'?{bet:10,mode:'formula'}:{},requestId:randomUUID()});
function post(r,c,idToken=token()){r.c.event={postData:{contents:JSON.stringify({idToken,command:c})}};return vm.runInContext('doPost(event)',r.c);}

test('unified public rate schedule run network free and ignore legacy private settings',()=>{
 const r=runtime();
 r.properties.set('HIGH_SCORE_CONTROL_ENABLED','true');r.properties.set('HIGH_SCORE_THRESHOLD','1000');r.properties.set('HIGH_SCORE_LOSS_PERCENT','100');
 vm.runInContext('verifyChallengeRuntime()',r.c);assert.equal(r.calls.length,0);
 assert.throws(()=>vm.runInContext('challengePolicy(2000000000,{})',r.c),e=>e.code==='failed-precondition');
 assert.equal(r.c.doGet().challengeVersion,2);
});
test('legacy receipt survives upgrade, challenge cannot be added on retry or leak private results',()=>{
 for(const mode of ['random','formula'])for(const opt of [false,true]){
   const r=runtime();post(r,command('load'));
   const rec=r.records.get('/accounts/alice.json').value;rec.game.credits=10000000;
   const c=command('deal');c.payload.mode=mode;c.payload.rateRevision=0;c.payload.seenBp=1000;if(opt)c.payload.challenge='tier-v1';
   const response=post(r,c);assert.equal(response.ok,true);assert.equal(response.state.credits,9999990);
   assert.equal(response.state.dealTerms.bp,1000);
   const record=r.records.get('/accounts/alice.json').value;
   assert.equal(record.dealControl.active,true);
   if(!opt)assert.equal(record.receipts[c.requestId].fingerprint,JSON.stringify(['deal',0,[10,mode,0,1000]]));
   assert.equal(post(r,c).state.credits,9999990);
   assert.equal(response.state.hand[1],null);
   assert.doesNotMatch(JSON.stringify(response),/controlledLoss|dealControl|deck|lossPercent/);
   if(opt)delete c.payload.challenge;else c.payload.challenge='tier-v1';
   assert.equal(post(r,c).error.code,'request-reused');
   record.lastActionAt=0;
   const advance={...command('advance'),revision:1,payload:{raise:true}};
   const next=post(r,advance);assert.equal(next.ok,true);assert.equal(next.state.dealTerms.bp,1000);
 }
});
test('challenge eligibility and server-only percentage are checked before any deduction',()=>{
 const r=runtime();post(r,command('load'));
 for(const payload of [{challenge:'tier-v1'},{challenge:true},{challenge:'tier-v1',challengeBp:10},{challenge:'future'}]){
   const c=command('deal');Object.assign(c.payload,payload);assert.equal(post(r,c).ok,false);
   assert.equal(r.records.get('/accounts/alice.json').value.game.credits,500);
 }
});
test('ordinary Apps Script gameplay retains central transfer receipt and balanced transfer sources',()=>{
 const r=runtime();post(r,command('load'));
 const path='/accounts/alice.json',snapshot=r.records.get(path),requestId=randomUUID(),now=Date.now();
 const transfer={id:`small-mary:bob:${requestId}`,requestId,sourceGame:'small-mary',sourceUid:'bob',sourceName:'Bob',targetGame:'golden-poker-7pk',targetUid:'alice',targetName:'Alice',recipientMode:'other',amount:100,sourceRevision:0,at:now};
 const received=planWallet(snapshot.value,transfer,'incoming',now);
 r.records.set(path,{value:received.record,revision:snapshot.revision+1});
 const c=command('deal');c.revision=1;const response=post(r,c);
 assert.equal(response.ok,true);assert.equal(response.state.credits,590);
 const record=r.records.get(path).value;
 assert.equal(record.monitor.sources.transferIn,100);assert.equal(record.monitor.sources.unexplained,0);
 assert.equal(record.arcadeTransfers.incoming[transfer.id].afterCredits,600);
 assert.equal(r.records.get('/monitorPlayers/alice.json').value.sources.transferIn,100);
 assert.ok(!JSON.stringify(response).includes('arcadeTransfers'));
});
test('owner compatibility runtime checks synthetic balances before writing only the version marker',()=>{
 const r=runtime();r.records.set('/serviceStatus.json',{value:{gameEnabled:true,monitorEnabled:true},revision:1});
 vm.runInContext('enableArcadeWalletCompatibility()',r.c);
 assert.equal(r.records.size,1);
 assert.deepEqual(r.records.get('/serviceStatus.json').value,{gameEnabled:true,monitorEnabled:true,arcadeWalletVersion:1});
});
test('Apps Script authenticates, stores private deck and exposes safe projection',()=>{
 const r=runtime();assert.equal(post(r,command('load')).state.credits,500);
 const c=command('deal'),a=post(r,c),b=post(r,c);assert.equal(a.ok,true);assert.equal(a.state.credits,490);assert.equal(b.state.credits,490);assert.equal(a.state.deck,undefined);
 assert.equal(r.records.get('/accounts/alice.json').value.game.deck.length,51);
 assert.deepEqual(r.records.get('/leaderboard/alice.json').value,{name:'Alice',photoURL:'https://lh3.googleusercontent.com/a/test',credits:490,revision:1,verified:true});
 assert.ok(r.calls.filter(c=>c.url.includes('accounts/alice')).every(c=>c.options.headers.Authorization==='Bearer owner-test-token'));
 assert.ok(!JSON.stringify(a).includes('owner-test-token'));assert.equal(source.match(/LockService/g).length,1);
 assert.match(source.slice(source.indexOf('function manageRates'),source.indexOf('function doPost')), /LockService[\s\S]*releaseLock\(\)[\s\S]*databaseRequest\(path\)/);
});
test('wrong audience, provider, UID or expired token rejected before database',()=>{
 for(const extra of [{aud:'other'},{iss:'other'},{sub:'bob'},{exp:1},{firebase:{sign_in_provider:'password'}}]){
  const r=runtime(),result=post(r,command('load'),token(extra));assert.equal(result.error.code,'unauthenticated');assert.equal(r.records.size,0);
 }
});
test('deployed bundle grants 500 once and daily 150 once, including leaderboard',()=>{
 const r=runtime();assert.equal(post(r,command('load')).state.credits,500);
 const daily=command('daily');assert.equal(post(r,daily).state.credits,650);
 assert.equal(post(r,daily).state.credits,650);
 assert.equal(post(r,command('load')).state.credits,650);
 assert.equal(r.records.get('/leaderboard/alice.json').value.credits,650);
});
test('malformed command rejected before URL fetch; maintenance fails closed',()=>{
 const r=runtime();assert.equal(post(r,{...command('deal'),payload:{credits:99999}}).error.code,'invalid-argument');assert.equal(r.calls.length,0);
 r.properties.set('GAME_ENABLED','false');assert.equal(post(r,command('load')).error.code,'maintenance');assert.equal(r.calls.length,0);
});
test('bundle commits audit once, exposes safe developer projections, and never leaks it to players',()=>{
 const r=runtime();post(r,command('load'));const c=command('daily');const response=post(r,c);post(r,c);
 const account=r.records.get('/accounts/alice.json').value;
 const summary=r.records.get('/monitorPlayers/alice.json').value;
 const audit=r.records.get('/auditEvents/alice.json').value;
 assert.equal(summary.credits,650);assert.equal(summary.sources.daily,150);assert.equal(summary.sources.legacy,false);
 assert.equal(audit.headRevision,1);assert.equal(Object.keys(audit.events).length,1);assert.equal(account.monitor.audit.headRevision,1);
 assert.ok(!JSON.stringify(summary).includes('deck'));assert.equal(response.state.monitor,undefined);
});
test('monitor outage preserves canonical audit and does not fail an already committed award',()=>{
 const r=runtime({failMonitor:true});post(r,command('load'));const c=command('daily');const response=post(r,c);
 assert.equal(response.ok,true);assert.equal(response.state.credits,650);
 assert.equal(r.records.get('/accounts/alice.json').value.monitor.audit.headRevision,1);
 assert.equal(post(r,c).state.credits,650);
});
test('owner initialization preserves live game and service flags, with no invented history',()=>{
 const r=runtime();post(r,command('load'));const account=r.records.get('/accounts/alice.json').value;delete account.monitor;
 account.game.credits=2407150;const before=JSON.stringify(account.game);
 r.records.set('/accounts.json',{revision:1,value:{alice:account}});
 r.records.set('/leaderboard.json',{revision:1,value:{alice:{name:'Alice'}}});
 r.records.set('/serviceStatus.json',{revision:1,value:{gameEnabled:true,apiUrl:'https://example.test/exec'}});
 vm.runInContext('initializeMonitoring()',r.c);
 const after=r.records.get('/accounts/alice.json').value;assert.equal(JSON.stringify(after.game),before);
 assert.equal(after.monitor.sources.baseline,2407150);assert.deepEqual(after.monitor.audit.events,{});
 const status=r.records.get('/serviceStatus.json').value;assert.equal(status.gameEnabled,true);assert.equal(status.apiUrl,'https://example.test/exec');assert.equal(status.monitorHistoryLimit,32);assert.equal(status.monitorCapabilities.grants,false);
});

const rateChange=(revision=0)=>({game:'7pk',action:'setRates',requestId:randomUUID(),revision,challenge:[10,15,25,40]});
test('verified 7PK developer only, monotonic settings, exactly one CAS, isolated status and repair',()=>{
 for(const r of [runtime(),runtime({owner:true,provider:false})]){
  assert.equal(post(r,rateChange()).error.code,'permission-denied');assert.equal(r.records.size,0);
  assert.ok(!r.properties.has('PUBLIC_DEAL_RATES_V2'));
 }
 const r=runtime({owner:true}),request=rateChange();
 for(const x of [{challenge:[10,20,50,101]},{challenge:[1.2,10,20,30]},{challenge:[-1,0,1,2]},{challenge:[10,5,15,22]},{uid:'alice'},{challenge:[10,11]}]){
  assert.equal(post(r,{...request,...x}).error.code,'invalid-argument');
 }
 assert.equal(r.calls.length,0);
 const result=post(r,request);assert.equal(result.ok,true);assert.equal(result.data.revision,1);
 assert.equal(result.data.challenge[3],40);assert.equal(r.calls.length,3);
 assert.equal(post(r,request).data.revision,1);
 assert.equal(post(r,{...request,challenge:[1,2,3,4]}).error.code,'request-reused');
 assert.equal(post(r,rateChange()).error.code,'conflict');
 assert.deepEqual([...r.records.keys()],['/serviceStatus/dealRates.json']);
 r.records.clear();
 assert.equal(post(r,{action:'syncRates',game:'7pk',requestId:randomUUID()}).data.revision,1);
 assert.equal(r.records.get('/serviceStatus/dealRates.json').value.challenge[3],40);
});
test('20M both paths require 12.5% acknowledgement, stale versions fail before spending; locked hand survives changes',()=>{
 for(const mode of ['formula','random'])for(const opt of [false,true]){
  const r=runtime({owner:true});post(r,command('load'));
  const snap=r.records.get('/accounts/alice.json');snap.value.game.credits=20000000;
  const c=command('deal');c.payload.mode=mode;if(opt)c.payload.challenge='tier-v1';
  for(const extra of [{},{rateRevision:1,seenBp:9000},{rateRevision:0,seenBp:0}]){
   assert.equal(post(r,{...c,payload:{...c.payload,...extra}}).error.code,'failed-precondition');
   assert.equal(r.records.get('/accounts/alice.json').value.game.credits,20000000);
  }
  const bp=1250;Object.assign(c.payload,{rateRevision:0,seenBp:bp});
  const deal=post(r,c);assert.equal(deal.state.dealTerms.bp,bp);
  assert.equal(deal.state.dealTerms.tier,1);
  assert.equal(deal.state.credits,19999990);
  assert.equal(post(r,rateChange()).data.revision,1);
  assert.equal(post(r,c).state.credits,19999990);
  const rec=r.records.get('/accounts/alice.json').value;rec.lastActionAt=0;
  const next=post(r,{...command('advance'),revision:1,payload:{raise:false}});
  assert.equal(next.state.dealTerms.bp,bp);
  assert.equal(next.state.dealTerms.revision,0);
  assert.equal(r.c.challengePolicy(20000000,{rateRevision:1,seenBp:1125}).bp,1125);
 }
});
test('legacy sub-threshold player keeps old deal fingerprint',()=>{
 const r=runtime();post(r,command('load'));const c=command('deal');
 assert.equal(post(r,c).ok,true);assert.equal(r.records.get('/accounts/alice.json').value.receipts[c.requestId].fingerprint,JSON.stringify(['deal',0,[10,'formula']]));
});

test('legacy clients get a notice, retransmission cannot confirm it, then same unified rate and one debit',()=>{
 for(const mode of ['random','formula'])for(const challenge of [false,true]){
  const r=runtime();post(r,command('load'));const path='/accounts/alice.json';r.records.get(path).value.game.credits=2000000000;
  const c=command('deal');c.payload.mode=mode;if(challenge)c.payload.challenge='tier-v1';
  for(let n=0;n<2;n++)assert.match(post(r,c).error.message,/80%.*未扣分/);
  assert.equal(r.records.get(path).value.game.credits,2000000000);
  const again={...c,requestId:randomUUID()};
  const confirmed=post(r,again);assert.equal(confirmed.state.dealTerms.bp,8000);
  assert.equal(post(r,again).state.credits,1999999990);
 }
});
