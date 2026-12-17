// 未啟用的雲端接頭。伺服器必須驗證 Firebase ID token、牌局版本及去重 ID。
// 雲端錯誤絕不回退單機計分，也不傳送本機餘額、牌組或結果。
const actions={deal:['bet','mode'],advance:['raise'],collect:[],double:[],guess:['choice'],daily:[],load:[]};
export function makeCommand(action,payload,revision,requestId){
 if(!Object.hasOwn(actions,action))throw new Error('Unsupported cloud action');
 if(!Number.isSafeInteger(revision)||revision<0||typeof requestId!=='string'||!requestId)throw new Error('Invalid command');
 const clean={};for(const key of actions[action])if(Object.hasOwn(payload,key))clean[key]=payload[key];
 return {game:'7pk',rulesVersion:1,action,payload:clean,revision,requestId};
}
export class CloudGameService {
 constructor(user,{endpoint,fetcher=globalThis.fetch,storage=globalThis.sessionStorage}={}){
   if(!endpoint||!/^https:\/\//.test(endpoint))throw new Error('尚未設定 7PK 雲端驗證服務。');
   this.user=user;this.endpoint=endpoint;this.fetcher=fetcher;this.storage=storage;this.enabled=true;this.persistent=true;this.key='7pk-cloud-pending:'+user.uid;this.closed=false;
   this.pending=JSON.parse(storage.getItem(this.key)||'null');
 }
 async load(){return this.execute('load',{},0);}
 subscribe(){return ()=>{};}
 async execute(action,payload={},revision=0){
   if(this.closed)throw new Error('帳號已切換。');
   const command=this.pending||makeCommand(action,payload,revision,crypto.randomUUID());
   this.storage.setItem(this.key,JSON.stringify(command));this.pending=command;
   const token=await this.user.getIdToken();
   const response=await this.fetcher(this.endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},credentials:'omit',body:JSON.stringify(command),signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw new Error('雲端尚未確認操作，請重試同一筆操作。');
   const data=await response.json();
   if(data.requestId!==command.requestId||data.state?.game!=='7pk'||!Number.isSafeInteger(data.state?.revision)||data.state.revision<command.revision||'deck' in data.state)throw new Error('無效的雲端回覆。');
   this.storage.removeItem(this.key);this.pending=null;return data.state;
 }
 dispose(){this.closed=true;}
}
