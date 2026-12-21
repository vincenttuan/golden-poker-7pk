import {mountUpdates} from '../client-update.js?v=2.3.0';
import {mountChallenge} from '../challenge-panel.js?v=2';
import {createCloudStatus} from './cloud-status.js?v=1.0.1';
import {createRemoteMnemonic} from './tv-mnemonic.js?v=1.0.1';
import {VERSION,parseTicket,randomHex,statusText} from './protocol.js?v=1.2.0';
import {openControlLink} from './connection.js?v=1.0.1';
import {RelayPeer} from './relay.js?v=1.0.1';
import {emptyState,view,canStart,cue} from './model.js?v=1.0.1';
import {CloudTVSession} from './cloud-session.js?v=1.0.2';
import {CloudGameService} from '../secure-service.js?v=2.3.0';
import {createUsageNotice} from '../arcade-usage.js?v=1';
import {taiwanDate} from '../engine.js';
import {setupLeaderboard,VerifiedLeaderboardSync} from '../leaderboard.js';
import {createPresence} from '../presence.js';
import {formulaHints} from '../cheat-sheet.js';
import {createArcadeAuth} from '../arcade-auth.js';
import {capturePairingEntry} from './pairing-entry.js?v=1.0.1';
import {advisorSnapshot,analyzeVisible} from './advisor.js?v=1.2.0';
import {Feedback} from './feedback.js?v=1.0.1';
import {$,renderMeters} from './shared-ui.js?v=1.2.0';
const sound=new Feedback({music:false});
const cloudStatus=createCloudStatus({send});
let state=emptyState(),draftBet=10,draftMode='formula',wireSeq=0,user=null,arcade=null,ticket=null,identity=null,peer=null,conn=null,connected=false,pending=false,awaiting=-1,lastPong=0,heartbeat=null,ackTimer=null,connectTimer=null,sessionKey='',generation=0,tvAudioReady=false,cameraStream=null,scanTimer=null;
const mnemonic=createRemoteMnemonic({button:$('tvMnemonicButton'),status:$('mnemonicStatus'),send,onPress:()=>inputFeedback()});
let adviceKey='',dbAPI=null,database=null,ranking=null,presence=null,stopPresence=null,accountGeneration=0,actionPending=false;
const usageContainer=document.createElement('div');document.querySelector('.keys').after(usageContainer);
const usageNotice=createUsageNotice({container:usageContainer,gameId:'golden-poker-7pk',getAccountKey:()=>user?.providerData?.find(p=>p.providerId==='google.com')?.uid});
const challenge=mountChallenge(document.querySelector('.mode-row'));
const cloud=new CloudTVSession({createService:u=>{const gen=accountGeneration;return new CloudGameService(u,{api:dbAPI,db:database,onUsage:value=>{if(gen===accountGeneration&&user?.uid===u.uid)return usageNotice.observe(value);}});},onChange:cloudChanged});
const leaderboard=setupLeaderboard({document,onVisibility:syncRanking});
function syncRanking(){
 stopPresence?.();stopPresence=null;
 if(user?.email==='vincenttuan@gmail.com'&&user.emailVerified&&leaderboard.open&&!document.hidden&&dbAPI)stopPresence=dbAPI.onValue(dbAPI.ref(database,'presence'),s=>leaderboard.presence(s.val()||{}),()=>leaderboard.presence(null));
 ranking?.watch(leaderboard.open&&!document.hidden,e=>leaderboard.update(e),()=>leaderboard.update(null,'排行榜暫時無法讀取，請稍後再試。'));
}
function cloudChanged(session){
 const oldRate=challenge.bp;
 const changed=session.ready&&session.state&&session.state!==state;
 if(changed){const first=!state.verified;state=session.state;if(first||canStart(state)){draftBet=Math.max(1,Math.min(state.bet,state.credits||state.bet));draftMode=state.mode;}wireSeq++;}
 render();const rateChanged=oldRate!==challenge.bp;if(!changed&&rateChanged)wireSeq++;if((changed||rateChanged)&&connected&&!actionPending)syncFrame();else if(!actionPending||session.busy)sendCloudStatus();
}
async function loadAccount(next){
 challenge.reset();const gen=++accountGeneration;presence?.close();presence=null;cloud.close();usageNotice.refresh();state=emptyState();draftBet=10;draftMode='formula';ranking?.session(next);leaderboard.session(next);syncRanking();render();
 if(!next)return;
 try{await cloud.connect(next);if(gen!==accountGeneration)return;presence=createPresence(dbAPI,database,next.uid);}
 catch(e){if(gen===accountGeneration)message('雲端存檔尚未就緒：'+e.message);}
 finally{if(gen===accountGeneration)render();}
}

$('version').textContent=`v${VERSION}`;
function message(text){$('feedbackStatus').textContent=text;if(!connected)$('pairStatus').textContent=text;}
function connection(text,ok=false){$('connection').textContent=text;$('connection').className='connection '+(ok?'online':'offline');}
function frame(){const v=cloud.ready?view(state):{...emptyState(),game:'7pk',preview:false};if(canStart(state)){v.bet=draftBet;v.mode=draftMode;}v.revision=wireSeq;return v;}
function persist(){if(!sessionKey)return;try{sessionStorage.setItem(sessionKey,JSON.stringify({draftBet,draftMode,wireSeq,ticket,identity}));}catch{message('瀏覽器無法保存配對，重新整理後可能需要再掃碼。');}}
function restoreSaved(){try{const saved=JSON.parse(sessionStorage.getItem(sessionKey)||'null');if(!saved)return;draftBet=saved.draftBet;draftMode=saved.draftMode;wireSeq=saved.wireSeq;ticket=saved.ticket;identity=saved.identity;if(!Number.isSafeInteger(wireSeq)||wireSeq<0||!Number.isSafeInteger(draftBet)||draftBet<1||!['formula','random'].includes(draftMode))throw Error();}catch{draftBet=10;draftMode='formula';wireSeq=0;ticket=null;identity=null;message('配對資訊無法還原，請重新掃碼；雲端牌局仍保留。');}}
function render(){
  const v=frame();renderMeters(v);mnemonic.update({mode:v.mode,connected});
  const ready=!!user&&connected&&!document.hidden&&cloud.ready,usable=ready&&!pending&&cloud.canAct,idle=canStart(state),stage=state.phase.startsWith('STAGE_'),prize=state.win>0;
  $('bet').value=draftBet;$('bet').disabled=!usable||!idle;
  $('minus').disabled=!usable||!idle||draftBet<=10;$('plus').disabled=!usable||!idle||draftBet+10>Math.min(1000000,state.credits);
  challenge.update(state,idle,cloud.ready,cloud.service?.status?.dealRates);
  $('random').textContent='隨機發牌';
  for(const m of ['formula','random']){$(m).disabled=!usable||!idle;$(m).setAttribute('aria-pressed',String(draftMode===m));}
  $('raise').disabled=!usable||!stage||state.credits<state.bet;$('raise').querySelector('b').textContent=`加注 +${state.bet}`;
  $('deal').disabled=(idle&&!challenge.ready)||!usable||!(stage||idle&&state.credits>=draftBet);$('deal').querySelector('b').textContent=stage?'不加注':'發牌';$('dealHint').textContent=stage?'發下一批牌':'開始新一局';
  $('collect').disabled=!usable||!prize;for(const id of ['small','big'])$(id).disabled=!usable||!prize||state.doubles>=5;
  $('modeHint').textContent=idle?'下局可調整底注與模式':'🔒 本局模式已鎖定';$('betHint').textContent=idle?'下局使用底注':'本局底注已鎖定';
  $('syncStatus').textContent=cloud.busy?'正在處理…':pending?'等候電視確認':connected?'✓ 已同步':'尚未連線';
  if(!ready)$('stage').textContent=!connected?'請先連接電視':!cloud.ready?'正在確認雲端牌局':'請保持控制台在前景';
  if(!cloud.ready)for(const id of ['credits','totalBet','win'])$(id).textContent='—';
  const quotaWait=cloud.service?.quota?.remainingMs()||0;
  $('cloudStatus').textContent=!user?'請先登入 Google':cloud.busy?(cloud.ready?'正在處理…':'正在載入雲端牌局…'):quotaWait?'Google 連線額度暫停，稍後手動重試':cloud.service?.pending?'有待確認操作，請勿重複下注':cloud.service?.connected===false?'雲端連線中斷，已保留牌局':cloud.ready&&!cloud.service?.enabled?'雲端服務維護中':cloud.ready?'✓ 正式雲端積分 · '+(user.displayName||'Google 玩家'):'尚未取得雲端存檔';
  $('cloudRetry').hidden=!user||cloud.ready&&!cloud.service?.pending&&cloud.service?.connected!==false&&!quotaWait;$('cloudRetry').disabled=cloud.busy||actionPending;
  $('dailyButton').disabled=!usable||!idle||state.lastDaily===taiwanDate();$('dailyButton').textContent=state.lastDaily===taiwanDate()?'今日已領':'每日 ＋150';$('leaderboardButton').disabled=!user||!ranking;
  $('advisorButton').disabled=!connected||!cloud.ready;refreshAdvice();
  $('hints').replaceChildren(...formulaHints({...v,exact:v.formulaRules===2}).map(text=>{const p=document.createElement('p');p.textContent=text;return p;}));
}
function refreshAdvice(){
  if(!$('advisorDialog').open)return;
  const snapshot=advisorSnapshot(frame()),key=JSON.stringify(snapshot);if(key===adviceKey)return;adviceKey=key;
  const advice=analyzeVisible(snapshot);$('advisorContext').textContent=advice.title;$('advisorCards').textContent=advice.position;$('advisorSummary').textContent=advice.summary;$('advisorSuggestion').textContent=advice.suggestion;$('advisorBasis').textContent=advice.basis+(challenge.bp?' 演算未計入高手模式的強制未中獎率 '+challenge.bp/100+'%。':'');
  $('advisorPredictions').replaceChildren(...advice.prediction.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));
  $('advisorUpdated').textContent=`第 ${snapshot.rounds+(snapshot.phase.startsWith('STAGE_')?1:0)} 局 · 已依目前牌況更新`;
}
$('advisorButton').onclick=()=>{inputFeedback();$('advisorDialog').showModal();adviceKey='';refreshAdvice();};
$('closeAdvisor').onclick=()=>$('advisorDialog').close();
function send(m){if(!conn?.open)return false;try{conn.send(m);return true;}catch{return false;}}
function sendCloudStatus(frame=false){
 const service=cloud.service;
 const status=!cloud.ready||cloud.busy?'checking':service?.quota?.remainingMs()>0?'quota':service?.connected===false?'offline':!service?.enabled?'maintenance':service?.pending?'uncertain':'ready';
 cloudStatus.update(status,{hasBoard:cloud.ready,frame});
}
function syncFrame(kind=null){
  persist();if(!cloud.ready){pending=false;render();sendCloudStatus();return;}
  if(!connected||!send({type:'frame',seq:wireSeq,view:frame(),challengeBp:challenge.bp,scoreTier:challenge.tier,cue:kind})){pending=false;render();return;}
  sendCloudStatus(true);pending=true;awaiting=wireSeq;clearTimeout(ackTimer);ackTimer=setTimeout(()=>{if(pending){message('雲端牌局已確認，電視尚未回覆。請重新同步畫面，不要重複下注。');$('resync').hidden=false;}},4000);render();
}
let tvFullscreen=false,fullscreenPending=false,fullscreenBlocked=false,fullscreenTimer;
function fullscreenState(s){
  if(!s||typeof s.active!=='boolean')return;tvFullscreen=s.active;fullscreenPending=false;clearTimeout(fullscreenTimer);$('tvFullscreen').disabled=!connected;$('tvFullscreen').textContent=tvFullscreen?'退出電視全螢幕':'開啟電視全螢幕';$('tvFullscreen').setAttribute('aria-pressed',String(tvFullscreen));
  if(s.blocked)fullscreenBlocked=true;if(tvFullscreen)fullscreenBlocked=false;
  $('fullscreenStatus').textContent=fullscreenBlocked?'電視瀏覽器需要確認：請在筆電點一下「全螢幕」。':tvFullscreen?'電視目前為全螢幕':'電視目前為視窗模式';
}
$('tvFullscreen').onclick=()=>{if(!connected||fullscreenPending)return;fullscreenPending=true;fullscreenBlocked=false;$('tvFullscreen').disabled=true;$('fullscreenStatus').textContent='正在通知電視…';send({type:'fullscreen',enabled:!tvFullscreen});fullscreenTimer=setTimeout(()=>{fullscreenPending=false;$('tvFullscreen').disabled=!connected;$('fullscreenStatus').textContent='尚未收到電視確認，請檢查連線再試。';},5000);};
function audioSync(){
  // 背景音樂固定由電視播放；此選單只決定音效，未啟用電視時不回退成手機音樂。
  const output=$('audioOutput').value==='phone'?'phone':'tv';sound.setActive(connected&&output==='phone');send({type:'audio',output,settings:sound.settings});
}
function loseConnection(text='連線中斷，雲端牌局已保留。'){
  cloudStatus.reset();
  connected=false;pending=false;fullscreenPending=false;clearTimeout(fullscreenTimer);$('tvFullscreen').disabled=true;clearInterval(heartbeat);clearTimeout(ackTimer);clearTimeout(connectTimer);sound.setActive(false);connection('已斷線');$('connectPanel').hidden=false;$('connect').hidden=!ticket;$('connect').textContent='重新連線到電視';$('connect').disabled=!user;message(text);render();
}
function closeConnection(sendEnd=false){generation++;if(sendEnd)send({type:'end'});conn?.close();peer?.destroy();conn=null;peer=null;loseConnection(sendEnd?'已結束電視連線。':'連線已關閉。');}
function readTicket(text){
  const parsed=parseTicket(text,location.href);
  if(ticket?.room!==parsed.room){wireSeq=0;identity={controller:randomHex(16),resume:randomHex()};}
  ticket=parsed;identity??={controller:randomHex(16),resume:randomHex()};$('pairDescription').textContent=`請核對電視編號 ${ticket.code}，將顯示你的正式雲端牌局。`;$('connect').hidden=false;$('connect').textContent=`確認連接電視 ${ticket.code}`;$('connect').disabled=!user;render();
}
function connect(){
  if(!user||!ticket)return;void sound.unlock();
  closeConnection();const gen=++generation;connection('連線中…');$('connect').disabled=true;$('connect').textContent='連線中，最多等候 35 秒…';$('cancelConnect').hidden=false;message('正在連接電視…');
  conn=openControlLink({PeerCtor:RelayPeer,room:ticket.room,config:async()=>({ticket}),hello:{type:'hello',version:1,relayBatch:true,key:ticket.key,...identity},
    onStatus:text=>{if(gen===generation)message(text);},
    onFailure:text=>{if(gen===generation){$('cancelConnect').hidden=true;loseConnection(text);}},
    onMessage:m=>{
      if(gen!==generation||!m||typeof m!=='object')return;
      if(m.type==='accepted'){
        clearTimeout(connectTimer);connected=true;mnemonic.update({mode:frame().mode,connected});$('cancelConnect').hidden=true;lastPong=Date.now();tvAudioReady=m.tvAudioReady===true;fullscreenState(m.fullscreen);mnemonic.receive(m.mnemonic);
        connection('電視已連線',true);$('connectPanel').hidden=true;message(tvAudioReady?'已連接電視，背景音樂由電視播放。':'已連接電視。請在筆電點一次「啟用電視聲音」，音樂就會從電視播放。');audioSync();syncFrame();
        clearInterval(heartbeat);heartbeat=setInterval(()=>{if(Date.now()-lastPong>20000){conn?.close();loseConnection('電視暫無回應，請重新連線。');return;}send({type:'ping'});},5000);
      }else if(m.type==='ack'&&m.seq===awaiting){pending=false;clearTimeout(ackTimer);$('resync').hidden=true;render();}
      else if(m.type==='pong'){lastPong=Date.now();if(!fullscreenPending)fullscreenState(m.fullscreen);mnemonic.receive(m.mnemonic);}
      else if(m.type==='mnemonic-state'){mnemonic.receive(m);}
      else if(m.type==='fullscreen-state'){fullscreenState(m);}
      else if(m.type==='audio-ready'){tvAudioReady=m.ready===true;audioSync();message(tvAudioReady?'電視聲音已就緒，音樂開關與音量可直接在手機調整。':'請在筆電點一次「啟用電視聲音」。');}
      else if(m.type==='ended'){closeConnection();ticket=null;identity=null;persist();$('connect').hidden=true;message('電視已結束連線，請重新掃碼。');}
      else if(m.type==='rejected'){conn?.close();$('cancelConnect').hidden=true;loseConnection(typeof m.message==='string'?m.message.slice(0,150):'配對未成功，請重新掃碼。');}
    }
  });
  void conn.start();
}
function inputFeedback(kind='button'){void sound.unlock();sound.play(kind);send({type:'effect',cue:kind});sound.vibrate(45);}
async function perform(action,payload={}){
 if(actionPending||!user||action!=='load'&&(!connected||pending||document.hidden||!cloud.canAct))return;
 actionPending=true;const before=state;let kind=null;
 try{inputFeedback();const next=await cloud.run(action,payload);if(action!=='load'){kind=cue(before,next,action);if(kind)sound.play(kind);if(['win','collect'].includes(kind))sound.vibrate([55,45,55]);if(kind==='lose')sound.vibrate([45,70,45]);}message(action==='daily'?'每日 ＋150 已由雲端確認':action==='load'?'已確認最新雲端牌局':statusText(frame()));}
 catch(e){message(e.code==='conflict'?'其他畫面已更新牌局，已同步最新狀態，請確認後再操作。':e.message);sound.play('error');}
 finally{actionPending=false;syncFrame(kind);render();}
}
$('cloudRetry').onclick=()=>cloud.service?perform('load'):loadAccount(user);
$('dailyButton').onclick=()=>perform('daily');
$('deal').onclick=()=>state.phase.startsWith('STAGE_')?perform('advance',{raise:false}):perform('deal',{bet:draftBet,mode:draftMode,...challenge.payload()});
$('raise').onclick=()=>perform('advance',{raise:true});$('collect').onclick=()=>perform('collect');for(const choice of ['small','big'])$(choice).onclick=()=>perform('guess',{choice});
function changeBet(n){if(!canStart(state)||pending||!connected||!cloud.canAct)return;if(!Number.isSafeInteger(n)||n<10||n>Math.min(1000000,state.credits)){message('底注需為 10 以上整數，且不能超過雲端積分。');render();return;}const old=draftBet;draftBet=n;inputFeedback(n>=old?'up':'down');wireSeq++;syncFrame();}
$('minus').onclick=()=>changeBet(draftBet-10);$('plus').onclick=()=>changeBet(draftBet+10);$('bet').onchange=()=>changeBet(Number($('bet').value));
for(const mode of ['formula','random'])$(mode).onclick=()=>{if(!canStart(state)||pending||!connected||!cloud.canAct)return;draftMode=mode;inputFeedback();wireSeq++;syncFrame();};
function cheat(show){$('cheatPanel').hidden=!show;$('cheatButton').setAttribute('aria-expanded',String(show));inputFeedback();}
$('cheatButton').onclick=()=>cheat($('cheatPanel').hidden);$('closeCheat').onclick=()=>cheat(false);
function settings(show){$('settingsPanel').hidden=!show;$('settingsButton').setAttribute('aria-expanded',String(show));}
$('settingsButton').onclick=()=>settings($('settingsPanel').hidden);$('closeSettings').onclick=()=>settings(false);
for(const k of ['music','effects','haptics']){$(k).checked=sound.settings[k];$(k).onchange=()=>{void sound.unlock();sound.save({[k]:$(k).checked});audioSync();};}
for(const k of ['musicVolume','effectsVolume']){$(k).value=sound.settings[k];$(k).oninput=()=>{sound.save({[k]:Number($(k).value)});audioSync();};}
$('enableSound').onclick=async()=>{settings(true);const ok=await sound.unlock();audioSync();message(!tvAudioReady?'背景音樂由電視播放：請先在筆電點一次「啟用電視聲音」。':ok?'音樂與音效設定已同步到電視。':'電視設定已同步；手機音效尚未啟用。');};
$('audioOutput').onchange=audioSync;
$('vibrationInfo').textContent=navigator.vibrate?'震動依手機與系統設定而定；按鍵會附短震及下沉回饋。':'此瀏覽器不支援網頁震動；仍提供按鍵下沉、亮框與音效。';
// 同分頁返回原遊戲，先送出 TV 結束訊息；不登出 Google，也不搬移試玩分數。
let returning=false;
$('returnOriginal').onclick=async event=>{
  event.preventDefault();if(returning)return;returning=true;$('returnOriginal').setAttribute('aria-disabled','true');$('returnOriginal').textContent='正在返回…';
  clearInterval(heartbeat);let deadline;
  try{if(conn?.open){send({type:'end'});await Promise.race([conn.flush(),new Promise(resolve=>{deadline=setTimeout(resolve,1500);})]);}}
  finally{clearTimeout(deadline);closeConnection();ticket=null;identity=null;scannedEntry.clear();persist();location.assign(new URL('index.html',location.href).href);}
};
$('disconnect').onclick=()=>{closeConnection(true);ticket=null;identity=null;persist();$('connect').hidden=true;settings(false);};
$('connect').onclick=connect;
$('cancelConnect').onclick=()=>{closeConnection();$('cancelConnect').hidden=true;message('已取消連線，可重新連接或重掃 QR Code。');};
$('useLink').onclick=()=>{try{readTicket($('pairInput').value.trim());$('pairInput').value='';connect();}catch(e){message(e.message);$('pairDescription').textContent=e.message;}};
const resync=document.createElement('button');resync.id='resync';resync.textContent='重新同步電視';resync.hidden=true;resync.onclick=()=>{if(connected)syncFrame();else connect();};$('feedbackStatus').after(resync);
function stopScan(){clearTimeout(scanTimer);scanTimer=null;cameraStream?.getTracks().forEach(t=>t.stop());cameraStream=null;$('camera').srcObject=null;}
function closeScan(){stopScan();$('scanner').close();}
$('closeScanner').onclick=closeScan;$('scanner').addEventListener('cancel',stopScan);$('scanner').addEventListener('close',stopScan);
$('scan').onclick=async()=>{
  if(!user)return;$('scanner').showModal();$('cameraStatus').textContent='請允許相機，對準電視上的 QR Code。';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(!$('scanner').open||document.hidden){stream.getTracks().forEach(t=>t.stop());return;}cameraStream=stream;$('camera').srcObject=stream;await $('camera').play();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),deadline=Date.now()+60000;
    const scan=()=>{
      if(!cameraStream||!$('scanner').open)return;if(Date.now()>deadline){stopScan();$('cameraStatus').textContent='掃描已暫停，請關閉後重試，或貼上配對連結。';return;}
      const video=$('camera');if(video.readyState>=2){const ratio=Math.min(1,720/video.videoWidth);canvas.width=Math.round(video.videoWidth*ratio);canvas.height=Math.round(video.videoHeight*ratio);ctx.drawImage(video,0,0,canvas.width,canvas.height);const found=jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'});if(found){try{readTicket(found.data);closeScan();connect();return;}catch(e){$('cameraStatus').textContent=e.message;}}}scanTimer=setTimeout(scan,160);
    };scan();
  }catch{stopScan();$('cameraStatus').textContent='無法開啟相機。請允許網站相機權限，或改貼完整配對連結。';}
};
let entryStorage;try{entryStorage=sessionStorage;}catch{}
const scannedEntry=capturePairingEntry({href:location.href,storage:entryStorage});
let initialLink=scannedEntry.link,authInitialized=false;if(location.hash)history.replaceState(null,'',location.pathname+location.search);
if(scannedEntry.error)message(scannedEntry.error);
if(initialLink){$('pairDescription').textContent=`已讀取電視 ${scannedEntry.code}，登入後自動連接。`;$('scan').hidden=true;$('login').textContent='Google 登入並連接電視';}
function authChanged(next){
  if(authInitialized&&user?.uid===next?.uid){return;}authInitialized=true;if(user&&user.uid!==next?.uid)closeConnection(true);user=next;void loadAccount(user);
  $('login').hidden=!!user;$('scan').disabled=!user;$('useLink').disabled=!user;$('login').disabled=false;
  $('authStatus').textContent=user?(initialLink?'Google 已登入，正在自動連接電視…':'Google 已登入，可用手機相機或 LINE 掃電視 QR Code。'):(initialLink?'只需登入 Google，就會自動連接這台電視。':'請使用手機相機或 LINE 掃描電視 QR Code；也可先登入後在這裡掃碼。');
  if(user){sessionKey='7pk-tv-cloud-session:'+user.uid;restoreSaved();if(initialLink){const incoming=initialLink;initialLink=null;scannedEntry.clear();try{readTicket(incoming);connect();}catch(e){ticket=null;identity=null;$('connect').hidden=true;$('scan').hidden=false;message(e.message);$('pairDescription').textContent=e.message;}}else if(ticket){$('connect').hidden=false;$('connect').textContent='恢復上次電視連線';$('connect').disabled=false;$('pairDescription').textContent=`電視編號 ${ticket.code}`;}}
  render();
}
async function initializeAuth(){
  $('login').disabled=true;$('authStatus').textContent='正在確認 Google 登入…';let timer;
  try{
    const [appSdk,authSdk,databaseSdk]=await Promise.race([Promise.all([import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js'),import('https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js')]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('登入元件載入逾時')),15000);})]);
    arcade=await createArcadeAuth({appSdk,authSdk,gameId:'golden-poker-7pk',migrateLegacyDefault:true});
    dbAPI=databaseSdk;database=dbAPI.getDatabase(arcade.app);ranking=new VerifiedLeaderboardSync(dbAPI,database);
    arcade.watch(sessions=>authChanged(sessions.find(s=>s.id==='golden-poker-7pk')?.user||null));authChanged(arcade.auth.currentUser);
    $('login').disabled=false;
    $('login').onclick=()=>{const signing=arcade.signIn();$('login').disabled=true;signing.then(()=>authChanged(arcade.auth.currentUser)).catch(e=>{$('authStatus').textContent=e.message||'登入未完成，請再試一次。';}).finally(()=>{$('login').disabled=false;});};
  }catch(e){$('authStatus').textContent=`登入尚未就緒：${e.message||'請檢查網路'}`;$('login').textContent='重試登入連線';$('login').disabled=false;$('login').onclick=initializeAuth;}finally{clearTimeout(timer);}
}
document.addEventListener('visibilitychange',()=>{syncRanking();if(document.hidden){stopScan();render();}else{if(connected)syncFrame();render();}});
window.addEventListener('pagehide',()=>{cloud.close();ranking?.watch(false);stopPresence?.();presence?.close();persist();stopScan();sound.stop();conn?.close();peer?.destroy();});
window.addEventListener('keydown',e=>{if(document.querySelector('dialog[open],.client-notice :focus,.tier-bar :focus')||/input|textarea|select/i.test(e.target.tagName)||e.repeat||e.ctrlKey||e.metaKey||$('scanner').open||$('advisorDialog').open||$('leaderboardDialog').open)return;const key=e.key.toLowerCase();if(key==='h'){cheat($('cheatPanel').hidden);return;}const id=key===' '?'deal':key==='enter'?'raise':key==='arrowleft'?'small':key==='arrowright'?'big':key==='c'?'collect':null;if(id&&!$(id).disabled){e.preventDefault();$(id).click();}});
mountUpdates(document.querySelector('.control-heading'),()=>!ticket&&!connected&&!conn&&!pending&&!actionPending&&!cloud.busy&&!cloud.service?.pending&&!cameraStream&&cloud.ready&&canStart(state));
render();initializeAuth();

// 從瀏覽器上一頁快取恢復時，重建已於 pagehide 關閉的雲端訂閱與配對。
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
