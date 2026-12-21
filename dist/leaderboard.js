import {rankIndex,rankBadge,addRankGuide} from './rank-badges.js?v=1';
import {googleAvatar,leaderboardEntry} from './leaderboard-entry.js?v=1';
export {googleAvatar,leaderboardEntry};
export function rankLeaderboard(entries){
  let rank=0;
  return Object.entries(entries||{}).filter(([,v])=>v&&Number.isSafeInteger(v.credits)&&v.credits>=0)
    .map(([uid,v])=>({uid,...v})).sort((a,b)=>b.credits-a.credits||(a.uid<b.uid?1:a.uid>b.uid?-1:0))
    .slice(0,100).map((v,i,rows)=>{if(i===0||v.credits!==rows[i-1].credits)rank=i+1;return {...v,rank};});
}
export function setupLeaderboard({document,onVisibility=()=>{}}){
  const $=id=>document.getElementById(id),dialog=$('leaderboardDialog');let uid=null,developer=false,presence=null,entriesCache=null;
  addRankGuide(document,$('leaderboardStatus'));
  $('leaderboardButton').onclick=()=>{dialog.showModal();onVisibility(true);};
  $('closeLeaderboard').onclick=()=>dialog.close();dialog.addEventListener('close',()=>onVisibility(false));
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  return {
    get open(){return dialog.open;},
    presence(next){presence=developer?next:null;if(entriesCache)this.update(entriesCache);},
    session(user){uid=user?.uid||null;developer=user?.email==='vincenttuan@gmail.com'&&user?.emailVerified===true;presence=null;entriesCache=null;$('leaderboardBody').replaceChildren();$('leaderboardStatus').textContent=uid?'排行榜載入中…':'登入 Google 帳號後即可查看排行榜。';},
    update(entries,error=''){
      if(error){$('leaderboardStatus').textContent=error;return;}
      entriesCache=entries;const rows=rankLeaderboard(entries);$('leaderboardBody').replaceChildren();
      for(const entry of rows){
        const tr=document.createElement('tr');if(entry.uid===uid)tr.className='is-me';
        const rank=document.createElement('td');rank.textContent=entry.rank;
        const player=document.createElement('td'),identity=document.createElement('div');identity.className='leaderboard-player';
        const avatar=googleAvatar(entry.photoURL);if(avatar){const img=document.createElement('img');img.src=avatar;img.alt='';img.width=28;img.height=28;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();identity.append(img);}
        const name=document.createElement('span');name.textContent=String(entry.name||'玩家')+(entry.uid===uid?'（你）':'');const info=document.createElement('div'),meta=document.createElement('div');
        info.className='rank-identity';meta.className='rank-meta';
        meta.append(rankBadge(document,rankIndex(entry.credits)));
        if(developer){const online=presence===null?null:Object.keys(presence[entry.uid]||{}).length>0;const indicator=document.createElement('small');indicator.className='leaderboard-presence'+(online?' is-online':'');indicator.textContent=online===null?'◌ 狀態同步中':online?'● 在線':'○ 離線';indicator.title='僅開發者可見；表示網站仍連線，斷線判定可能稍有延遲。';meta.append(indicator);}
        info.append(name,meta);identity.append(info);player.append(identity);
        const credits=document.createElement('td');credits.textContent=entry.credits.toLocaleString('en-US');tr.append(rank,player,credits);$('leaderboardBody').append(tr);
      }
      $('leaderboardStatus').textContent=rows.length?`前 ${rows.length} 位玩家 · 同分並列 · 雲端驗證成績`:'目前還沒有玩家紀錄。';
    }
  };
}
// 單機試玩投影：只能寫自己的 UID，並與未來可信任排行榜分開。
export class TrialLeaderboardSync {
  constructor(api,db,{storage=globalThis.localStorage}={}){
    this.api=api;this.db=db;this.user=null;this.generation=0;this.stop=null;this.queued=null;this.running=false;
    let source;try{source=storage.getItem('7pk-ranking-source');}catch{}
    this.sourceId=/^[a-zA-Z0-9-]{1,64}$/.test(source||'')?source:crypto.randomUUID();
    try{storage.setItem('7pk-ranking-source',this.sourceId);}catch{}
  }
  session(user){this.generation++;this.user=user;this.queued=null;this.stop?.();this.stop=null;}
  watch(visible,onData=()=>{},onError=()=>{}){
    this.stop?.();this.stop=null;if(!visible||!this.user)return;
    const {api,db}=this,generation=this.generation;
    this.stop=api.onValue(api.query(api.ref(db,'trialLeaderboard'),api.orderByChild('credits'),api.limitToLast(100)),snapshot=>{if(generation===this.generation)onData(snapshot.val());},e=>{if(generation===this.generation)onError(e);});
  }
  publish(user,state){
    if(!user||this.user?.uid!==user.uid)return;
    this.queued={uid:user.uid,entry:{...leaderboardEntry(user,state),sourceId:this.sourceId,verified:false},generation:this.generation};
    void this.flush();
  }
  async flush(){
    if(this.running)return;this.running=true;
    try{while(this.queued){
      const job=this.queued;this.queued=null;if(job.generation!==this.generation)continue;
      const {api,db}=this;
      try{await api.runTransaction(api.ref(db,'trialLeaderboard/'+job.uid),current=>{
        if(job.generation!==this.generation)return;
        if(current?.sourceId===job.entry.sourceId&&current.revision>job.entry.revision)return;
        if(current?.sourceId===job.entry.sourceId&&current.revision===job.entry.revision&&current.credits===job.entry.credits&&current.name===job.entry.name&&current.photoURL===job.entry.photoURL)return;
        return {...job.entry,updatedAt:api.serverTimestamp()};
      },{applyLocally:false});}catch{/* 排名失敗不影響牌局；下次操作／登入再同步。 */}
    }}finally{this.running=false;}
  }
}
// 正式排行榜只讀取伺服器投影，瀏覽器沒有寫分入口。
export class VerifiedLeaderboardSync {
 constructor(api,db){this.api=api;this.db=db;this.user=null;this.stop=null;this.generation=0;}
 session(user){this.generation++;this.user=user;this.stop?.();this.stop=null;}
 watch(visible,onData=()=>{},onError=()=>{}){this.stop?.();this.stop=null;if(!visible||!this.user)return;const {api,db,generation}=this;this.stop=api.onValue(api.query(api.ref(db,'leaderboard'),api.orderByChild('credits'),api.limitToLast(100)),s=>{if(generation===this.generation)onData(s.val());},onError);}
 publish(){}
}
