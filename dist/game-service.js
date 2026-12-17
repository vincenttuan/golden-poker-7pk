import {freshState,reduceAction,validSaved,publicState} from './engine.js?v=1.1.1';
export class LocalPreviewService {
 constructor(){this.state=freshState();this.enabled=true;this.persistent=false;}
 async load(){return publicState(this.state);}
 subscribe(){return ()=>{};}
 async execute(action,payload,revision){if(revision!==this.state.revision)throw new Error('牌局已更新，請重試。');this.state={...reduceAction(this.state,action,payload),revision:revision+1};return publicState(this.state);}
 dispose(){}
}
export class LocalGameService {
 constructor(uid,{indexedDB=globalThis.indexedDB}={}){
   this.uid=uid;this.enabled=true;this.persistent=true;this.listeners=new Set();this.closed=false;
   this.ready=new Promise((resolve,reject)=>{const r=indexedDB.open('golden-poker-7pk-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('accounts');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(new Error('瀏覽器無法儲存進度，請允許網站儲存空間。'));});
   this.channel=typeof BroadcastChannel==='function'?new BroadcastChannel('golden-poker-7pk'):null;
   if(this.channel)this.channel.onmessage=e=>{if(e.data===this.uid&&!this.closed)this.load().then(s=>this.listeners.forEach(f=>f(s))).catch(()=>{});};
 }
 async transact(action,payload,revision){
   const db=await this.ready;if(this.closed)throw new Error('帳號已切換。');
   return new Promise((resolve,reject)=>{
     const tx=db.transaction('accounts','readwrite'),store=tx.objectStore('accounts'),r=store.get(this.uid);let result,failure;
     r.onsuccess=()=>{try{
       const current=r.result||freshState();
       if(!validSaved(current)&&action!=='reset')throw new Error('存檔格式異常，請重設試玩。');
       if(action&&action!=='reset'&&current.revision!==revision)throw new Error('另一個分頁已更新牌局，請重新整理後繼續。');
       const next=action?{...(action==='reset'?freshState():reduceAction(current,action,payload)),revision:(Number.isSafeInteger(current.revision)?current.revision:0)+1}:current;
       store.put(next,this.uid);result=publicState(next);
     }catch(e){failure=e;tx.abort();}};
     tx.oncomplete=()=>{if(action)this.channel?.postMessage(this.uid);resolve(result);};
     tx.onabort=()=>reject(failure||new Error('儲存失敗，這次操作未扣分。'));tx.onerror=()=>{};
   });
 }
 load(){return this.transact();}
 execute(action,payload,revision){return this.transact(action,payload,revision);}
 subscribe(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
 dispose(){this.closed=true;this.channel?.close();this.listeners.clear();void this.ready.then(db=>db.close());}
}
