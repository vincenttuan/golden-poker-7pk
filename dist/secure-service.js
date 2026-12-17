// 前端只傳動作，不傳帳號、分數、牌組或時間；正式模式不回退本機計分。
const actions={deal:['bet','mode'],advance:['raise'],collect:[],double:[],guess:['choice'],daily:[],load:[]};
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
 constructor(user,{api,db,endpoint,fetcher=(...args)=>globalThis.fetch(...args),storage=globalThis.sessionStorage,timeout=20000}={}){
   if(!user?.uid||(!api&&!/^https:\/\//.test(endpoint||'')))throw new Error('尚未設定 7PK 雲端驗證服務。');
   Object.assign(this,{user,api,db,endpoint,fetcher,storage,timeout,persistent:true,closed:false,pending:null,latest:null,status:null});
   this.key='7pk-cloud-pending:'+user.uid;this.listeners=new Set();
   try{this.pending=JSON.parse(storage?.getItem(this.key)||'null');}catch{}
   this.ready=api?Promise.all([
     new Promise((resolve,reject)=>{this.stop=api.onValue(api.ref(db,`accounts/${user.uid}/public`),snap=>{try{const v=snap.val();if(v)this.receive(v);resolve();}catch(e){reject(e);}},reject);}),
     new Promise((resolve,reject)=>{this.stopStatus=api.onValue(api.ref(db,'serviceStatus'),snap=>{this.status=snap.val();resolve();for(const f of this.listeners)if(this.latest)f(this.latest);},reject);})
   ]):Promise.resolve();
 }
 get enabled(){return this.api?this.status?.gameEnabled===true:true;}
 receive(value){
   if(this.closed)return;
   const next=cloudView(value);
   if(!this.latest||next.revision>=this.latest.revision)this.latest=next;
   if(this.pending&&this.latest.receipts[this.pending.requestId]!==undefined)this.clearPending();
   for(const f of this.listeners)f(this.latest);
 }
 clearPending(){this.pending=null;try{this.storage?.removeItem(this.key);}catch{}}
 async load(){await this.ready;return this.execute('load',{},0);}
 subscribe(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
 async execute(action,payload={},revision=0){
   await this.ready;
   if(this.closed)throw cloudError('cancelled','帳號已切換。');
   if(!this.enabled)throw cloudError('maintenance','安全服務維護中，請稍後再試。');
   if(this.inflight)throw cloudError('busy','操作正在確認。');
   const endpoint=this.api?this.status?.apiUrl:this.endpoint;
   if(this.api&&!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint||''))throw cloudError('unavailable','安全服務尚未設定。');
   const command=this.pending||makeCommand(action,payload,revision,crypto.randomUUID());
   this.pending=command;try{this.storage?.setItem(this.key,JSON.stringify(command));}catch{}
   this.inflight=true;
   try{
     const idToken=await this.user.getIdToken();if(this.closed)throw cloudError('cancelled','帳號已切換。');
     const response=await this.fetcher(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',redirect:'follow',body:JSON.stringify({idToken,command}),signal:AbortSignal.timeout(this.timeout)});
     if(!response.ok)throw cloudError('unavailable','尚未確認結果，請按「確認上次操作」。');
     const result=await response.json();
     if(!result.ok)throw cloudError(result.error?.code||'unavailable',result.error?.message||'連線異常，請重試。');
     if(result.requestId!==command.requestId||result.state?.revision<command.revision)throw cloudError('unavailable','尚未收到正確的操作回覆。');
     this.receive(result.state);this.clearPending();return this.latest||cloudView(result.state);
   }catch(e){
     if(!this.closed&&this.latest?.receipts[command.requestId]!==undefined){this.clearPending();return this.latest;}
     if(['invalid-argument','request-reused','conflict','rate-limited','failed-precondition','out-of-range','data-loss','unauthenticated'].includes(e.code))this.clearPending();
     throw e;
   }finally{this.inflight=false;}
 }
 dispose(){this.closed=true;this.stop?.();this.stopStatus?.();this.listeners.clear();}
}
