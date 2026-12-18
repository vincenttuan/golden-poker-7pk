import {createRelayOutbox,relayMessages} from './relay-outbox.js?v=1.0.1';
// 獨立顯示中繼：不寫正式帳戶，只傳白名單畫面；不傳 Google token／UID／私牌。
const CONFIG={apiKey:'AIzaSyAfaFzGyQYal33EsnAV2noWeZFGQVBkr9w',authDomain:'golden-7pk-tv-preview.firebaseapp.com',projectId:'golden-7pk-tv-preview',appId:'1:313456297081:web:42cdfe60fcf73114b940a8',databaseURL:'https://golden-7pk-tv-preview-default-rtdb.asia-southeast1.firebasedatabase.app'};
let runtimePromise;
async function runtime(){
  if(!runtimePromise)runtimePromise=(async()=>{
    const [apps,auth,db]=await Promise.all(['app','auth','database'].map(name=>import(`https://www.gstatic.com/firebasejs/12.6.0/firebase-${name}.js`)));
    const app=apps.getApps().find(a=>a.name==='7pk-tv-preview-relay')||apps.initializeApp(CONFIG,'7pk-tv-preview-relay');
    const identity=auth.getAuth(app);await auth.setPersistence(identity,auth.browserSessionPersistence);await identity.authStateReady();
    if(!identity.currentUser)await auth.signInAnonymously(identity);
    return {db,s:db.getDatabase(app),uid:identity.currentUser.uid};
  })().catch(e=>{runtimePromise=null;throw e;});
  return runtimePromise;
}
class Events{
  constructor(){this.events=new Map();}
  on(name,fn){const callbacks=this.events.get(name)||[];callbacks.push(fn);this.events.set(name,callbacks);return this;}
  emit(name,value){for(const fn of this.events.get(name)||[])fn(value);}
}
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
class RelayChannel extends Events{
  constructor(peer,connectionId,role){
    super();this.peer=peer;this.id=connectionId;this.role=role;this.open=false;this.seq=0;this.seen=-1;this.batch=false;
    this.outbox=createRelayOutbox({canBatch:()=>this.batch,onError:()=>this.emit('error',{type:'network'}),write:payload=>{
      const seq=++this.seq,{db,s}=this.peer.r,packet={id:this.id,seq,payload,at:db.serverTimestamp()};
      return db.set(db.ref(s,`${this.peer.path}/${this.role==='tv'?'fromTV':'fromPhone'}/slot${seq%16}`),packet);
    }});
  }
  send(message){if(!this.open)throw Error('closed');this.outbox.send(message);}
  receive(packet){
    if(!this.open||packet.id!==this.id||!Number.isSafeInteger(packet.seq)||packet.seq<=this.seen)return;
    this.seen=packet.seq;
    try{for(const message of relayMessages(packet.payload)){if(['hello','accepted'].includes(message?.type)&&message.relayBatch===true)this.batch=true;this.emit('data',message);}}
    catch{this.emit('error',{type:'network'});}
  }
  flush(){return this.outbox.flush();}
  close(){if(!this.open)return;this.open=false;this.emit('close');}
}
// 與頁面既有 connection 介面相容，傳輸改為 Firebase HTTPS/WebSocket。
export class RelayPeer extends Events{
  constructor(tvId,options={}){super();this.tv=!!tvId;this.ticket=options.config.ticket;this.path=`rooms/${this.ticket.room}/${this.ticket.key}`;this.runtimeFactory=options.runtimeFactory||runtime;this.stopped=false;this.unsubs=[];this.channels=[];queueMicrotask(()=>this.init());}
  async init(){
    try{
      this.r=await this.runtimeFactory();if(this.stopped)return;
      const {db,s,uid}=this.r;
      if(this.tv){
        await db.set(db.ref(s,this.path),{meta:{owner:uid,createdAt:db.serverTimestamp(),expiresAt:this.ticket.hardExpires}});
        this.disconnect=db.onDisconnect(db.ref(s,this.path));await this.disconnect.remove();
        if(this.stopped){await db.remove(db.ref(s,this.path));return;}
        this.listen('fromPhone',packet=>{
          let message;try{message=JSON.parse(packet.payload);}catch{return;}
          if(message.type==='hello'&&(!this.channel||this.channel.id!==packet.id)){
            const next=new RelayChannel(this,packet.id,'tv');next.open=true;this.channel=next;this.channels.push(next);this.emit('connection',next);
          }
          this.channel?.receive(packet);
        });
      }
      this.emit('open',this.tv?'7pk-tv-'+this.ticket.room:id());
    }catch(e){if(!this.stopped)this.emit('error',{type:e.code==='PERMISSION_DENIED'?'peer-unavailable':'network'});}
  }
  listen(direction,callback){
    const {db,s}=this.r,location=db.ref(s,`${this.path}/${direction}`);
    const event=snapshot=>{if(!this.stopped){const p=snapshot.val();if(p&&typeof p.payload==='string')callback(p);}};
    const error=()=>{if(!this.stopped)this.emit('error',{type:'network'});};
    this.unsubs.push(db.onChildAdded(location,event,error),db.onChildChanged(location,event,error));
  }
  connect(){
    const channel=new RelayChannel(this,id(),'phone');this.channel=channel;this.channels.push(channel);
    queueMicrotask(async()=>{
      try{
        const {db,s,uid}=this.r,claim=db.ref(s,`${this.path}/controller`);
        // 先讀目前綁定，確保交易不會以尚未載入的 null 覆寫既有控制者。
        const current=await db.get(claim);if(current.exists()&&current.val()!==uid)throw Error('claimed');
        if(!current.exists()){const result=await db.runTransaction(claim,value=>value===null?uid:undefined,{applyLocally:false});if(!result.committed||result.snapshot.val()!==uid)throw Error('claimed');}
        if(this.stopped)return;
        this.listen('fromTV',packet=>channel.receive(packet));channel.open=true;channel.emit('open');
      }catch{if(!this.stopped)channel.emit('error',{type:'pair-denied'});}
    });return channel;
  }
  destroy(){
    if(this.stopped)return;this.stopped=true;this.unsubs.forEach(fn=>fn());this.channels.forEach(c=>c.close());
    if(this.tv&&this.r){const {db,s}=this.r;void db.remove(db.ref(s,this.path)).catch(()=>{});void this.disconnect?.cancel().catch(()=>{});}
  }
}
