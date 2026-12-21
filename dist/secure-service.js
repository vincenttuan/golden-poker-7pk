// 前端只傳動作，不傳帳號、分數、牌組或時間；正式模式不回退本機計分。
import {createQuotaGuard} from './arcade-quota.js?v=1';
const actions={deal:['bet','mode','challenge','rateRevision','seenBp'],advance:['raise'],collect:[],double:[],guess:['choice'],daily:[],load:[]};
const cloudError=(code,message)=>Object.assign(new Error(message),{code});
export function makeCommand(action,payload,revision,requestId){
 if(!Object.hasOwn(actions,action))throw new Error('Unsupported cloud action');
 if(!Number.isSafeInteger(revision)||revision<0||typeof requestId!=='string'||!requestId)throw new Error('Invalid command');
 const clean={};for(const key of actions[action])if(Object.hasOwn(payload,key))clean[key]=payload[key];
 return {game:'7pk',rulesVersion:1,action,payload:clean,revision,requestId};
}
export function cloudView(value){
 if(!value||value.game!=='7pk'||value.verified!==true||value.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||'deck' in value||!['BET_INIT','STAGE_1','STAGE_2','STAGE_3','SHOWDOWN','DOUBLE'].includes(value.phase))throw cloudError('data-loss','雲端回覆格式不正確。');
 if(!['credits','bet','totalBet','win','rounds','doubles'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0))throw cloudError('data-loss','雲端數值不正確。');
 const hand=value.hand||[],count={BET_INIT:0,STAGE_1:3,STAGE_2:5,STAGE_3:6,SHOWDOWN:7,DOUBLE:7}[value.phase];
 if(!Array.isArray(hand)||hand.length!==count||hand.some((c,i)=>value.phase.startsWith('STAGE_')&&i===1?c!==null:!Number.isInteger(c)||c<0||c>53))throw cloudError('data-loss','雲端牌面格式不正確。');
 return {...value,hand,result:value.result||null,formula:value.formula??null,formulaRules:value.formulaRules??null,doubleCard:value.doubleCard??null,doubleOutcome:value.doubleOutcome??null,lastDaily:value.lastDaily||'',receipts:value.receipts||{}};
}
export class CloudGameService {
 constructor(user,{api,db,endpoint,fetcher=(...args)=>globalThis.fetch(...args),storage=globalThis.sessionStorage,timeout=20000,quotaGuard=createQuotaGuard(),onUsage=()=>{}}={}){
   if(!user?.uid||(!api&&!/^https:\/\//.test(endpoint||'')))throw new Error('尚未設定 7PK 雲端驗證服務。');
   Object.assign(this,{user,api,db,endpoint,fetcher,storage,timeout,persistent:true,closed:false,pending:null,latest:null,status:null});
   this.key='7pk-cloud-pending:'+user.uid;this.listeners=new Set();
   try{this.pending=JSON.parse(storage?.getItem(this.key)||'null');}catch{}
   this.readyWaiters=new Set();this.stops=[];this.connected=!api;this.subscriptionGeneration=0;
   this.quota=quotaGuard;this.onUsage=onUsage;this.requests=new Set();
   if(api)this.startSubscriptions();
 }
 get enabled(){return this.api?this.status?.gameEnabled===true:true;}
 startSubscriptions(){
   for(const stop of this.stops)stop();this.stops=[];
   const generation=++this.subscriptionGeneration;this.subscriptionError=null;this.accountReady=false;this.statusReady=false;this.connected=false;
   const fail=e=>{if(this.closed||generation!==this.subscriptionGeneration)return;this.subscriptionError=e;this.connected=false;this.notify();};
   const watch=(path,receive)=>this.stops.push(this.api.onValue(this.api.ref(this.db,path),snap=>{
     if(this.closed||generation!==this.subscriptionGeneration)return;
     try{receive(snap.val());this.notify();}catch(e){fail(e);}
   },fail));
   watch(`accounts/${this.user.uid}/public`,v=>{if(v)this.receive(v,false);this.accountReady=true;});
   watch('serviceStatus',v=>{this.status=v;this.statusReady=true;});
   watch('.info/connected',v=>{this.connected=v===true;});
 }
 notify(){for(const f of this.readyWaiters)f();for(const f of this.listeners)f(this.latest);}
 waitForReady(signal){
   // 訂閱逾時不破壞訂閱；權限／訂閱錯誤則於下次重試重建，避免永久卡住。
   if(this.subscriptionError)this.startSubscriptions();
   return new Promise((resolve,reject)=>{
     const finish=e=>{this.readyWaiters.delete(check);signal.removeEventListener('abort',check);e?reject(e):resolve();};
     const check=()=>{
       if(signal.aborted)return finish(signal.reason);
       if(this.subscriptionError)return finish(this.subscriptionError);
       if(!this.api||(this.accountReady&&this.statusReady&&this.connected))finish();
     };
     this.readyWaiters.add(check);signal.addEventListener('abort',check,{once:true});check();
   });
 }
 acknowledged(command){return !!this.latest&&Object.hasOwn(this.latest.receipts,command.requestId)&&Number.isSafeInteger(this.latest.receipts[command.requestId])&&this.latest.receipts[command.requestId]>=command.revision&&this.latest.receipts[command.requestId]<=this.latest.revision;}
 receive(value,emit=true){
   if(this.closed)return;
   const next=cloudView(value);
   if(!this.latest||next.revision>=this.latest.revision)this.latest=next;
   if(this.pending&&this.acknowledged(this.pending))this.clearPending(this.pending.requestId);
   const operation=this.operation;
   // 只接受同一 requestId 的伺服器回執；其他分頁更新 revision 不算本次成功。
   if(operation?.command&&this.acknowledged(operation.command))operation.confirm?.(this.latest);
   if(emit)this.notify();
 }
 clearPending(requestId){if(this.pending?.requestId!==requestId)return;this.pending=null;try{this.storage?.removeItem(this.key);}catch{}}
 async load(){return this.execute('load',{},0);}
 subscribe(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
 async execute(action,payload={},revision=0){
   if(this.closed)throw cloudError('cancelled','帳號已切換。');
   if(this.inflight)throw cloudError('busy','操作正在確認。');
   const controller=new AbortController(),{signal}=controller,operation={controller};
   this.operation=operation;this.inflight=true;this.requests.add(operation);
   // 包含 Firebase 初始化、取 token、HTTP 與讀取本文，整段等待都有上限。
   const timer=setTimeout(()=>controller.abort(cloudError('deadline-exceeded','連線等候過久，請使用上方重試按鈕重新確認。')),this.timeout);
   const cleanup=()=>{clearTimeout(timer);this.requests.delete(operation);};
   signal.addEventListener('abort',cleanup,{once:true});
   let cancel;
   const cancelled=new Promise((_,reject)=>{cancel=()=>reject(signal.reason);signal.addEventListener('abort',cancel,{once:true});});
   const run=async()=>{
     await this.waitForReady(signal);signal.throwIfAborted();
     if(!this.enabled)throw cloudError('maintenance','安全服務維護中，請稍後再試。');
     // 公開存檔由後端寫入；已有存檔且沒有待確認命令，省去額外 Apps Script load。
     if(action==='load'&&this.api&&this.latest&&!this.pending)return this.latest;
     this.quota.assertAllowed();
     const endpoint=this.api?this.status?.apiUrl:this.endpoint;
     if(this.api&&!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint||''))throw cloudError('unavailable','安全服務尚未設定。');
     const command=this.pending||makeCommand(action,payload,revision,crypto.randomUUID());
     operation.command=command;this.pending=command;try{this.storage?.setItem(this.key,JSON.stringify(command));}catch{}
     const confirmed=new Promise(resolve=>{operation.confirm=resolve;});
     const request=async()=>{
       operation.httpStarted=true;
       try{
       const idToken=await this.user.getIdToken();signal.throwIfAborted();
       this.quota.assertAllowed();
       const response=await this.fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',body:JSON.stringify({idToken,command}),signal});
       signal.throwIfAborted();
       if(!response.ok)throw cloudError('unavailable','尚未確認結果，請按「確認上次操作」。');
       const result=await response.json();signal.throwIfAborted();
       if(this.closed)return this.latest;
       // 即時回執先完成遊戲時，原 HTTP 僅補提醒，不重送、不回退牌局。
       if(result.usage!==undefined){try{Promise.resolve(this.onUsage(result.usage)).catch(()=>{});}catch{}}
       this.quota.observe(result.error);this.quota.observe(result.quota);
       if(operation.gameComplete)return this.latest;
       if(!result.ok)throw Object.assign(cloudError(result.error?.code||'unavailable',result.error?.message||'連線異常，請重試。'),{reason:result.error?.reason,scope:result.error?.scope,retryAfterMs:result.error?.retryAfterMs});
       if(result.requestId!==command.requestId||result.state?.revision<command.revision)throw cloudError('unavailable','尚未收到正確的操作回覆。');
       this.receive(result.state);this.clearPending(command.requestId);return this.latest;
       }finally{operation.httpSettled=true;if(operation.gameComplete)cleanup();}
     };
     return Promise.race([request(),confirmed]);
   };
   try{
     return await Promise.race([run(),cancelled]);
   }catch(e){
     const command=operation.command;
     if(!this.closed&&command&&this.acknowledged(command)){this.clearPending(command.requestId);return this.latest;}
     if(command&&['invalid-argument','request-reused','conflict','rate-limited','failed-precondition','out-of-range','data-loss','unauthenticated'].includes(e.code))this.clearPending(command.requestId);
     throw e;
   }finally{
     operation.gameComplete=true;signal.removeEventListener('abort',cancel);
     // 原總 deadline 保留給背景提醒；下一操作無須等它，切換帳號一律取消。
     if(!operation.httpStarted||operation.httpSettled||signal.aborted){cleanup();controller.abort(cloudError('cancelled','本次等待已結束。'));}
     this.operation=null;this.inflight=false;
   }
 }
 dispose(){this.closed=true;for(const operation of this.requests)operation.controller.abort(cloudError('cancelled','帳號已切換。'));for(const stop of this.stops)stop();this.listeners.clear();}
}
