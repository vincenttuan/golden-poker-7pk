import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {readFileSync} from 'node:fs';import {createHmac,randomUUID} from 'node:crypto';
import {sameProjection} from '../server/projection-equality.js';
const source=readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8');
const DAILY='Service invoked too many times for one day: urlfetch.';
function firebaseValue(value){
 if(value==null)return undefined;
 if(Array.isArray(value))return value.length?value.map(v=>firebaseValue(v)??null):undefined;
 if(typeof value!=='object')return value;
 const entries=Object.keys(value).sort().map(k=>[k,firebaseValue(value[k])]).filter(([,v])=>v!==undefined);
 return entries.length?Object.fromEntries(entries):undefined;
}
function fixture({cacheEnabled=true}={}){
 const h={now:1800000000000,records:new Map(),cache:new Map(),calls:[],usageReports:[],props:new Map([['GAME_ENABLED','true'],['DRAW_SECRET','synthetic-secret']]),propertyReads:0,propertyWrites:0};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[h.now]));}static now(){return h.now;}}
 h.write=(path,value)=>h.records.set(path,{etag:String(+(h.records.get(path)?.etag||0)+1),value:firebaseValue(value)});
 const scriptCache={get:k=>{if(h.cacheFailure)throw new Error('cache unavailable');const v=h.cache.get(k);return v&&v.until>h.now?v.text:null;},put:(k,text,ttl)=>{if(h.cacheFailure)throw new Error('cache unavailable');h.cache.set(k,{text,until:h.now+ttl*1000});},remove:k=>{if(h.cacheFailure)throw new Error('cache unavailable');h.cache.delete(k);}};
 h.c=vm.createContext({console:{log(){},warn(){}},Date:Clock,Intl,JSON,Map,Set,Uint32Array,
   ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
   ArcadeUsage:{recordUsage:report=>{h.usageReports.push(JSON.parse(JSON.stringify(report)));if(h.reportUsage)return h.reportUsage(report);const count=report.events.reduce((n,e)=>n+e.count,0);return {schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count,isLowerBound:false,warning:false,asOf:h.now,nextExpiryAt:report.events[0].at+86400000,warningClearsAt:null};}},
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>{h.propertyReads++;return h.props.get(k)||null;},setProperty:(k,v)=>{h.propertyWrites++;h.props.set(k,v);}})},
   ...(cacheEnabled?{CacheService:{getScriptCache:()=>scriptCache}}:{}),ScriptApp:{getOAuthToken:()=>'synthetic-owner-token'},
   Utilities:{getUuid:randomUUID,computeHmacSha256Signature:(s,key)=>Array.from(createHmac('sha256',key).update(s).digest()),base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString()})},
   UrlFetchApp:{fetch:(url,options)=>{
     const path=url.includes('accounts:lookup')?'auth':new URL(url).pathname.replace(/\.json$/,'');
     const call={path,method:options.method,options,at:h.now};h.calls.push(call);h.before?.(call);
     if(h.httpCode)return {getResponseCode:()=>h.httpCode,getContentText:()=>JSON.stringify({}),getAllHeaders:()=>({})};
     let value,etag,code=200;
     if(path==='auth')value={users:[{localId:'alice',displayName:'Alice',emailVerified:true,providerUserInfo:[{providerId:'google.com',rawId:'100000000001'}],...h.authOverrides}]};
     else{
       const old=h.records.get(path);etag=old?.etag||'0';value=old?.value||null;
       if(options.method==='put'){
         assert.equal(typeof options.headers['if-match'],'string','all account/projection writes remain conditional');
         if(options.headers['if-match']!==etag)code=412;
         else{h.write(path,JSON.parse(options.payload));({value,etag}=h.records.get(path));h.afterWrite?.(call);}
       }
     }
     return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(value),getAllHeaders:()=>h.noEtag?{}:{ETag:etag}};
   }}
 });vm.runInContext(source,h.c);
 h.command=(action='load',revision=0)=>({game:'7pk',rulesVersion:1,action,revision,payload:action==='deal'?{bet:10,mode:'random'}:action==='advance'?{raise:false}:{},requestId:randomUUID()});
 h.token=(extra={})=>'e30.'+Buffer.from(JSON.stringify({aud:'golden-7pk-vincenttuan',iss:'https://securetoken.google.com/golden-7pk-vincenttuan',sub:'alice',exp:h.now/1000+3600,auth_time:h.now/1000-60,iat:h.now/1000,firebase:{sign_in_provider:'google.com'},...extra})).toString('base64url')+'.test';
 h.post=(command,providedToken)=>{h.now+=1000;return h.c.doPost({postData:{contents:JSON.stringify({idToken:providedToken===undefined?h.token():providedToken,command})}});};
 h.measure=command=>{h.calls=[];h.propertyReads=0;h.propertyWrites=0;const result=h.post(command);return {result,count:h.calls.length,paths:h.calls.map(c=>c.method+' '+c.path)};};
 h.account=()=>h.records.get('/accounts/alice').value;
 return h;
}
test('usage reports exact attempt timestamps once after all projections without additional URLFetch',()=>{
 const h=fixture();h.before=()=>{h.now+=17;};const command=h.command();
 const first=h.measure(command);assert.equal(first.count,9);assert.equal(first.result.usage.count,9);assert.equal(h.usageReports.length,1);
 let report=h.usageReports[0];assert.equal(report.googleSubject,'100000000001');assert.equal(report.gameId,'golden-poker-7pk');
 assert.deepEqual(report.events,h.calls.map(c=>({at:c.at,count:1})));
 assert.doesNotMatch(JSON.stringify(first.result),/100000000001|googleSubject|synthetic-owner-token/);
 assert.doesNotMatch(JSON.stringify([...h.records.values()]),/100000000001|googleSubject/,'Google subject never enters account, ranking or monitor projections');
 const replay=h.measure(command);assert.equal(replay.count,2);assert.equal(replay.result.usage.count,2);assert.equal(h.usageReports.length,2,'same game request retry consumes new attempts');
 report=h.usageReports[1];assert.deepEqual(report.events,h.calls.map(c=>({at:c.at,count:1})));
 h.c.doGet();h.c.verifyQuotaRuntime();assert.equal(h.usageReports.length,2,'health/editor checks are not player activity');
});

test('usage includes failed post-auth calls and CAS conflicts, but never trusts failed auth or client subject',()=>{
 const h=fixture();h.before=c=>{if(c.path!=='auth')throw Error('network');};let m=h.measure(h.command());
 assert.equal(m.result.ok,false);assert.equal(m.count,2);assert.equal(m.result.usage.count,2);assert.equal(h.usageReports.length,1);
 h.before=null;h.authOverrides={disabled:true};m=h.measure(h.command());assert.equal(m.count,1);assert.equal(m.result.usage.status,'unavailable');assert.equal(h.usageReports.length,2);assert.equal(h.usageReports.at(-1).googleSubject,null);
 h.authOverrides={providerUserInfo:[{providerId:'google.com'}]};m=h.measure(h.command());assert.equal(m.result.ok,true);assert.equal(m.result.usage.status,'unavailable');assert.equal(h.usageReports.length,3);assert.equal(h.usageReports.at(-1).googleSubject,null);
 h.authOverrides=undefined;h.before=null;h.post(h.command());let conflicted=false;
 h.before=c=>{if(!conflicted&&c.path==='/accounts/alice'&&c.method==='put'){conflicted=true;h.write(c.path,h.account());}};
 m=h.measure(h.command('deal'));assert.equal(m.count,8);assert.equal(m.result.usage.count,8);
 const reports=h.usageReports.length;h.post(h.command(),h.token({sub:'forged',googleSubject:'fake'}));assert.equal(h.usageReports.length,reports+1);assert.equal(h.usageReports.at(-1).googleSubject,null);
});

test('Library absence, throw, unavailable or malformed result preserves successful balance and response privacy',()=>{
 for(const mode of ['absent','throw','unavailable','malformed','extra']){
   const h=fixture();if(mode==='absent')delete h.c.ArcadeUsage;
   if(mode==='throw')h.reportUsage=()=>{throw Error('private-identity-secret');};
   if(mode==='unavailable')h.reportUsage=()=>({schemaVersion:1,status:'unavailable',reason:'private-identity-secret'});
   if(mode==='malformed')h.reportUsage=()=>({schemaVersion:1,status:'ok',count:0,googleSubject:'private-identity-secret'});
   if(mode==='extra')h.reportUsage=()=>({schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,isLowerBound:true,warning:true,asOf:h.now,nextExpiryAt:h.now+1000,warningClearsAt:h.now+1000,googleSubject:'private-identity-secret'});
   const m=h.measure(h.command());assert.equal(m.count,9);assert.equal(m.result.ok,true);assert.equal(m.result.state.credits,500);assert.equal(m.result.usage.status,mode==='extra'?'ok':'unavailable');
   assert.doesNotMatch(JSON.stringify(m.result),/private-identity-secret|googleSubject/);assert.ok(h.usageReports.length<=1);
 }
});

test('daily fuse blocked attempts are excluded and do not reuse a previous verified subject',()=>{
 const h=fixture();h.post(h.command());h.before=c=>{if(c.path==='/leaderboard/alice')throw Error(DAILY);};
 let m=h.measure(h.command('deal'));assert.equal(m.result.ok,true);assert.equal(m.count,4);assert.equal(m.result.usage.count,4);const n=h.usageReports.length;
 m=h.measure(h.command());assert.equal(m.count,0);assert.equal(m.result.usage.status,'unavailable');assert.equal(h.usageReports.length,n);
});

test('editor usage consumer uses only diagnostic namespace, exactly 100 attempts and zero URLFetch',()=>{
 const h=fixture();assert.throws(()=>h.c.verifyUsageIntegrationRuntime(''));let calls=0;
 h.c.ArcadeUsage.recordDiagnosticUsage=input=>{calls++;assert.equal(input.gameId,'golden-poker-7pk');assert.equal(input.runId,'synthetic-shared-run');assert.equal(input.googleSubject,undefined);assert.deepEqual(JSON.parse(JSON.stringify(input.events)),[{at:h.now,count:100}]);return {schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,isLowerBound:true,warning:true,asOf:h.now,nextExpiryAt:h.now+1000,warningClearsAt:h.now+1000};};
 assert.equal(h.c.verifyUsageIntegrationRuntime('synthetic-shared-run').verified,true);assert.equal(calls,1);assert.equal(h.calls.length,0);assert.equal(h.usageReports.length,0);assert.equal(h.records.size,0);
 h.c.ArcadeUsage.recordDiagnosticUsage=()=>{calls++;return {schemaVersion:1,status:'unavailable'};};assert.throws(()=>h.c.verifyUsageIntegrationRuntime('synthetic-shared-run'));assert.equal(calls,2,'no diagnostic retry after failure');
});

test('anonymous lookup failures report actual attempts once without leaking aggregate totals',()=>{
 for(const mode of ['http400','network','disabled','missingSubject','badSubject']){
   const h=fixture();if(mode==='http400')h.httpCode=400;if(mode==='network')h.before=()=>{throw Error('network');};
   if(mode==='disabled')h.authOverrides={disabled:true};if(mode==='missingSubject')h.authOverrides={providerUserInfo:[{providerId:'google.com'}]};
   if(mode==='badSubject')h.authOverrides={providerUserInfo:[{providerId:'google.com',rawId:'not a valid subject'}]};
   h.reportUsage=()=>({schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,isLowerBound:true,warning:true,asOf:h.now,nextExpiryAt:h.now+1000,warningClearsAt:h.now+1000,recordedTotal:88888,actualRemaining:11112});
   const m=h.measure(h.command());assert.equal(h.usageReports.length,1,mode);const report=h.usageReports[0];
   assert.equal(report.googleSubject,null);assert.equal(report.quotaExhausted,false);assert.equal(report.events.reduce((n,e)=>n+e.count,0),m.count);
   assert.deepEqual(m.result.usage,{schemaVersion:1,status:'unavailable'});assert.doesNotMatch(JSON.stringify(m.result),/recordedTotal|actualRemaining|88888/);
 }
});

test('only newly caught typed daily errors set quotaExhausted, including failed lookup and swallowed projection errors',()=>{
 for(const stage of ['auth','projection']){
   const h=fixture();if(stage==='projection')h.post(h.command());h.usageReports=[];
   h.before=c=>{if(stage==='auth'||c.path==='/leaderboard/alice')throw Error(DAILY);};
   const m=h.measure(h.command(stage==='auth'?'load':'deal'));
   assert.equal(h.usageReports.length,1);assert.equal(h.usageReports[0].quotaExhausted,true);assert.equal(h.usageReports[0].googleSubject,stage==='auth'?null:'100000000001');
   assert.equal(m.result.ok,stage==='projection');assert.equal(m.count,stage==='auth'?1:4);
   const blocked=h.measure(h.command());assert.equal(blocked.count,0);assert.equal(h.usageReports.length,1,'cooldown must not extend exhaustion observation');
   h.now+=300001;h.before=null;const recovered=h.measure(h.command());assert.equal(recovered.result.ok,true);assert.equal(h.usageReports.at(-1).quotaExhausted,false,'each execution resets the observation');
 }
});

test('short throttling, HTTP429, unrelated daily errors and upper-layer lookalike errors never mark daily exhaustion',()=>{
 for(const kind of ['short','http429','network','unrelated','upper']){
   const h=fixture();if(kind==='http429')h.httpCode=429;
   else if(kind==='upper')vm.runInContext("applyCommand=function(){throw new GameError('unavailable','Service invoked too many times: urlfetch.');};",h.c);
   else h.before=()=>{throw Error({short:'Service invoked too many times in a short time: urlfetch.',network:'network failed',unrelated:'Service invoked too many times: properties.'}[kind]);};
   const m=h.measure(h.command());assert.equal(h.usageReports.length,1);assert.equal(h.usageReports[0].quotaExhausted,false,kind);assert.equal(m.result.ok,false);
 }
});

test('zero-attempt local rejects and client-supplied quota flags never write aggregate reports',()=>{
 const h=fixture();h.post(h.command(),'bad');h.post(h.command(),h.token({exp:0}));
 h.c.doPost({postData:{contents:JSON.stringify({idToken:h.token(),command:h.command(),quotaExhausted:true})}});
 h.props.set('GAME_ENABLED','false');h.post(h.command());
 assert.equal(h.calls.length,0);assert.equal(h.usageReports.length,0);
});

test('anonymous report failure preserves authentication error and is never retried',()=>{
 const h=fixture();h.httpCode=400;h.reportUsage=()=>{throw Error('library unavailable');};
 const m=h.measure(h.command());assert.equal(m.count,1);assert.equal(h.usageReports.length,1);assert.equal(m.result.error.code,'unauthenticated');assert.equal(m.result.usage.status,'unavailable');
});

test('quota monitor diagnostic uses a separate namespace and only exposes verified summary metadata',()=>{
 const h=fixture(),calls=[];assert.throws(()=>h.c.verifyQuotaMonitorIntegrationRuntime());
 const summary={schemaVersion:1,status:'ok',recordedTotal:1000,actualRemaining:null,referenceRemaining:null,completeWindow:false,games:['small-mary','golden-poker-5pk','golden-poker-7pk'].map((gameId,i)=>({gameId,recorded:[600,300,100][i]}))};
 h.c.ArcadeUsage.recordDiagnosticQuota=input=>{calls.push(['record',JSON.parse(JSON.stringify(input))]);};
 h.c.ArcadeUsage.getDiagnosticQuotaSummary=input=>{calls.push(['read',JSON.parse(JSON.stringify(input))]);return summary;};
 assert.equal(h.c.verifyQuotaMonitorIntegrationRuntime('synthetic-quota-monitor').verified,true);
 assert.deepEqual(calls,[['record',{runId:'synthetic-quota-monitor',gameId:'golden-poker-7pk',events:[{at:h.now,count:100}]}],['read',{runId:'synthetic-quota-monitor'}]]);
 assert.equal(h.calls.length,0);assert.equal(h.records.size,0);assert.equal(h.usageReports.length,0);
 summary.recordedTotal=900;assert.throws(()=>h.c.verifyQuotaMonitorIntegrationRuntime('synthetic-quota-monitor'));assert.equal(calls.length,4,'failure does not repeat the diagnostic');
});

test('health identifies quota backend without external or property calls',()=>{
 const h=fixture();assert.equal(h.c.doGet().quotaVersion,1);assert.equal(h.c.doGet().usageVersion,1);assert.equal(h.c.doGet().quotaMonitorVersion,1);assert.equal(h.calls.length,0);assert.equal(h.propertyReads,0);
});

test('exact URLFetch budget: cold create 9, warm action 6, replay/load 2, expired load 5',()=>{
 const h=fixture();assert.equal(h.measure(h.command()).count,9);
 const deal=h.command('deal');let m=h.measure(deal);assert.equal(m.count,6);assert.equal(m.result.ok,true);
 assert.deepEqual(m.paths,['post auth','get /accounts/alice','put /accounts/alice','put /leaderboard/alice','put /auditEvents/alice','put /monitorPlayers/alice']);
 assert.equal(h.measure(deal).count,2);assert.equal(h.measure(h.command()).count,2);
 assert.equal(h.propertyReads,2,'only GAME_ENABLED + circuit property for load');assert.equal(h.propertyWrites,0);
 h.now+=61000;m=h.measure(h.command());assert.equal(m.count,5);assert.equal(m.result.ok,true);
});
test('cache missing, evicted, malformed or unavailable preserves exact cold budget and money',()=>{
 for(const mode of ['absent','evicted','malformed','unavailable','oversize']){
   const h=fixture({cacheEnabled:mode!=='absent'});h.post(h.command());
   if(mode==='evicted')h.cache.clear();
   if(mode==='malformed')for(const entry of h.cache.values())entry.text='{bad json';
   if(mode==='unavailable')h.cacheFailure=true;
   if(mode==='oversize'){h.c.large={revision:99,name:'字'.repeat(40000)};h.c.testStore=h.c.projectionStore('/leaderboard');const snap=h.c.testStore.read('large');h.c.testStore.compareAndSet('large',snap.etag,h.c.large);assert.ok(!h.cache.has('7pk-projection-v1:/leaderboard/large'));h.cache.clear();}
   const m=h.measure(h.command('deal'));assert.equal(m.result.state.credits,490,mode);assert.equal(m.count,9,mode);
 }
});
test('cache contains only allowed projections, no token, private cards, accounts or canonical receipts',()=>{
 const h=fixture();h.post(h.command());h.post(h.command('deal'));
 assert.equal(h.cache.size,3);for(const [key,entry] of h.cache){assert.match(key,/^7pk-projection-v1:\/(leaderboard|auditEvents|monitorPlayers)\/alice$/);assert.ok(entry.until<=h.now+60000);assert.doesNotMatch(entry.text,/"(?:deck|hand|idToken|receipts|acks)"|synthetic-owner-token|synthetic-secret/);}
 assert.throws(()=>h.c.projectionStore('/accounts'));
});
test('cached ETag conflict forces fresh GET even if another request repopulates stale cache',()=>{
 const h=fixture();h.post(h.command());const key='7pk-projection-v1:/leaderboard/alice',stale=h.cache.get(key);
 const store=h.c.projectionStore('/leaderboard'),old=store.read('alice');h.write('/leaderboard/alice',{revision:2,credits:600});
 h.calls=[];assert.equal(store.compareAndSet('alice',old.etag,{revision:3,credits:700}),false);
 h.cache.set(key,stale);const fresh=store.read('alice');assert.equal(fresh.value.revision,2);
 assert.equal(store.compareAndSet('alice',fresh.etag,{revision:3,credits:700}),true);
 assert.deepEqual(h.calls.map(c=>c.method),['put','get','put']);assert.equal(h.records.get('/leaderboard/alice').value.credits,700);
});
test('older projection never overwrites a newer revision despite stale cache',()=>{
 const h=fixture();h.post(h.command());h.write('/leaderboard/alice',{revision:50,credits:900});
 const m=h.measure(h.command('deal'));assert.equal(m.result.ok,true);assert.equal(m.count,7);
 assert.equal(h.records.get('/leaderboard/alice').value.revision,50);assert.equal(h.account().game.credits,490);
});
test('canonical account always re-GETs after 412; short cache never controls balance',()=>{
 const h=fixture();h.post(h.command());let conflicted=false;
 h.before=call=>{if(!conflicted&&call.path==='/accounts/alice'&&call.method==='put'){conflicted=true;h.write(call.path,h.account());}};
 const m=h.measure(h.command('deal'));assert.equal(m.result.ok,true);assert.equal(m.count,8);
 assert.equal(m.paths.filter(p=>p==='get /accounts/alice').length,2);assert.equal(h.account().game.credits,490);
});
test('daily quota opens bounded fuse: 1 failed lookup then zero fetch during cooldown, no midnight reset assumption',()=>{
 const h=fixture();h.before=()=>{throw new Error(DAILY);};const cmd=h.command();let m=h.measure(cmd);
 assert.equal(m.count,1);assert.equal(m.result.error.code,'resource-exhausted');assert.equal(m.result.error.reason,'google-urlfetch-daily');assert.equal(m.result.error.scope,'owner');assert.equal(m.result.error.retryAfterMs,300000);assert.equal(h.propertyWrites,1);
 m=h.measure(cmd);assert.equal(m.count,0);assert.equal(m.result.error.retryAfterMs,299000);assert.equal(h.propertyWrites,0);assert.equal(h.records.size,0);
 h.now+=300001;h.before=null;m=h.measure(cmd);assert.equal(m.result.ok,true);assert.equal(m.count,9);
});
test('quota during projection returns committed success plus quota and stops remaining fetches',()=>{
 const h=fixture();h.post(h.command());const cmd=h.command('deal');h.before=call=>{if(call.path==='/leaderboard/alice')throw new Error(DAILY);};
 let m=h.measure(cmd);assert.equal(m.result.ok,true);assert.equal(m.result.state.credits,490);assert.equal(m.result.quota.reason,'google-urlfetch-daily');assert.equal(m.count,4);
 assert.equal(Object.keys(h.account().monitor.audit.events).length,1);m=h.measure(cmd);assert.equal(m.count,0);assert.equal(m.result.error.code,'resource-exhausted');
 h.now+=300001;h.before=null;m=h.measure(cmd);assert.equal(m.result.state.credits,490);assert.equal(m.count,8);assert.equal(Object.keys(h.account().monitor.audit.events).length,1);
});
test('quota on ambiguous canonical commit preserves receipt and same-command retry never pays/debits twice',()=>{
 const h=fixture();h.post(h.command());const cmd=h.command('deal');h.afterWrite=call=>{if(call.path==='/accounts/alice')throw new Error(DAILY);};
 let m=h.measure(cmd);assert.equal(m.result.ok,false);assert.equal(m.result.error.reason,'google-urlfetch-daily');assert.equal(m.count,3);assert.equal(h.account().game.credits,490);
 assert.equal(h.measure(cmd).count,0);h.now+=300001;h.afterWrite=null;m=h.measure(cmd);
 assert.equal(m.result.ok,true);assert.equal(m.result.state.credits,490);assert.equal(m.paths.filter(p=>p==='put /accounts/alice').length,0);
});
test('ordinary timeout after commit also repairs projections on identical replay without duplicate debit',()=>{
 const h=fixture();h.post(h.command());const cmd=h.command('deal');h.afterWrite=call=>{if(call.path==='/accounts/alice')throw new Error('Timed out');};
 assert.equal(h.measure(cmd).result.error.code,'unavailable');h.afterWrite=null;const m=h.measure(cmd);
 assert.equal(m.count,5);assert.equal(m.result.state.credits,490);assert.equal(h.account().revision,1);
});
test('short-time throttling, HTTP 429 and unrelated service quotas never set owner daily fuse',()=>{
 for(const failure of ['Service invoked too many times in a short time: urlfetch.','Service invoked too many times for one day: properties.','短時間內叫用下列服務的次數過多：urlfetch。','短时间内调用下列服务的次数过多：urlfetch。','每秒叫用下列服務的次數過多：urlfetch。','單日叫用下列服務的次數過多：properties。','Network unavailable',429]){
   const h=fixture();if(typeof failure==='number')h.httpCode=failure;else h.before=()=>{throw new Error(failure);};
   const m=h.measure(h.command());assert.equal(m.result.ok,false);assert.equal(m.result.error.reason,undefined);assert.equal(h.propertyWrites,0);
   assert.equal(h.measure(h.command()).count,1);
 }
});
test('actual Traditional Chinese, Simplified Chinese and English daily exceptions open the fuse',()=>{
 for(const failure of ['單日叫用下列服務的次數過多：urlfetch。','单日调用下列服务的次数过多：urlfetch。','一天内调用下列服务的次数过多：urlfetch。','Service invoked too many times: urlfetch.']){
   const h=fixture();h.before=()=>{throw new Error(failure);};const m=h.measure(h.command());
   assert.equal(m.result.error.reason,'google-urlfetch-daily',failure);assert.equal(m.count,1);assert.equal(h.measure(h.command()).count,0);
 }
});
test('RTDB omitted empty values and key order compare equal; real changes do not',()=>{
 assert.ok(sameProjection({a:1,b:null,c:[],d:{},riskFlags:[]},{a:1}));assert.ok(sameProjection({b:2,a:1},{a:1,b:2}));
 assert.ok(sameProjection({flags:['one','two']},{flags:{0:'one',1:'two'}}));
 assert.equal(sameProjection({credits:100,revision:1},{credits:101,revision:1}),false);
 assert.equal(sameProjection({a:[]},{a:[0]}),false);
});
test('Properties budget: normal load 2 reads, first random deal 4 reads, no per-fetch property writes',()=>{
 const h=fixture();h.measure(h.command());assert.equal(h.propertyReads,2);assert.equal(h.propertyWrites,0);
 const m=h.measure(h.command('deal'));assert.equal(m.count,6);assert.equal(h.propertyReads,4);assert.equal(h.propertyWrites,0);
 h.measure(h.command());assert.equal(h.propertyReads,2);assert.equal(h.propertyWrites,0);
});
test('bounded conflicts: two conflicts at every CAS use 25 attempts; canonical third conflict stops at 7',()=>{
 for(const always of [false,true]){
   const h=fixture();h.post(h.command());h.cache.clear();const attempts=new Map();
   h.before=call=>{if(call.method!=='put')return;const n=(attempts.get(call.path)||0)+1;attempts.set(call.path,n);if(always||n<3)h.write(call.path,h.records.get(call.path)?.value);};
   const m=h.measure(h.command('deal'));assert.equal(m.count,always?7:25);assert.equal(m.result.ok,!always);
   assert.equal(h.account().game.credits,always?500:490);if(always)assert.equal(m.result.error.code,'conflict');
 }
});
test('malformed, expired, foreign-project and wrong-provider claims reject with zero URLFetch',()=>{
 const h=fixture();const invalid=[null,17,'','bad-token','e30.bm90LWpzb24.test',...[
   {aud:'another-project'},{iss:'another-issuer'},{sub:'bad/uid'},{sub:17},{exp:1},{exp:'9999999999'},{auth_time:null},{auth_time:-1},{iat:null},{iat:h.now/1000+3600},{firebase:{sign_in_provider:'password'}}
 ].map(extra=>h.token(extra))];
 for(const token of invalid){h.calls=[];const result=h.post(h.command(),token);assert.equal(result.error.code,'unauthenticated');assert.equal(h.calls.length,0);assert.equal(h.records.size,0);}
});
test('forged well-formed claims always reach Google lookup and never grant access when Google rejects',()=>{
 const h=fixture();h.httpCode=400;const result=h.post(h.command(),h.token());
 assert.equal(result.error.code,'unauthenticated');assert.equal(h.calls.length,1);assert.equal(h.calls[0].path,'auth');assert.equal(h.records.size,0);
});
test('Google UID, disabled, verified-email and revocation checks remain mandatory after precheck',()=>{
 for(const authOverrides of [{localId:'bob'},{disabled:true},{emailVerified:false},{validSince:'9999999999'}]){
   const h=fixture();h.authOverrides=authOverrides;const result=h.post(h.command());
   assert.equal(result.error.code,'unauthenticated');assert.equal(h.calls.length,1);assert.equal(h.records.size,0);
 }
});
test('editor quota smoke is entirely synthetic: no fetch, properties, cache or player writes',()=>{
 const h=fixture();h.before=()=>assert.fail('runtime smoke must not call UrlFetch');
 const result=h.c.verifyQuotaRuntime();assert.equal(result.verified,true);assert.equal(h.calls.length,0);assert.equal(h.propertyReads,0);assert.equal(h.propertyWrites,0);assert.equal(h.records.size,0);assert.equal(h.cache.size,0);
});
test('isolated editor CAS check uses exactly four calls and only its unique backendChecks path',()=>{
 const h=fixture(),result=h.c.verifyQuotaCASRuntime();assert.equal(result.verified,true);assert.equal(result.urlFetchAttempts,4);assert.equal(h.calls.length,4);assert.equal(h.records.size,1);
 assert.ok(h.calls.every(c=>/^\/backendChecks\/quota-/.test(c.path)));assert.deepEqual(h.calls.map(c=>c.method),['get','put','put','get']);assert.equal(h.records.values().next().value.value.state,'committed');
});
test('isolated check stops at first quota or missing-ETag error without retry or player mutation',()=>{
 for(const quota of [true,false]){const h=fixture();if(quota)h.before=()=>{throw new Error(DAILY);};else h.noEtag=true;
   assert.throws(()=>h.c.verifyQuotaCASRuntime());assert.equal(h.calls.length,1);assert.equal(h.records.size,0);
 }
});
