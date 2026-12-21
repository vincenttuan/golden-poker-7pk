import {mountUpdates} from '../client-update.js?v=2.3.0';
import {challengeLabel} from '../challenge-panel.js?v=2';
import {VERSION,TTL,ROOM_TTL,randomHex,ticketURL,canJoin,validFrame,shouldRotatePairing} from './protocol.js?v=1.2.0';
import {RelayPeer} from './relay.js?v=1.0.1';
import {$,renderTV,setDoublePulse} from './shared-ui.js?v=1.2.0';
import {Feedback} from './feedback.js?v=1.0.1';
import {createFullscreenControl} from './fullscreen.js?v=1.0.1';
import {createTVMnemonic} from './tv-mnemonic.js?v=1.0.1';
const mnemonic=createTVMnemonic({button:$('tvMnemonicButton'),panel:$('tvMnemonic'),header:document.querySelector('.tv-heading'),onState:send});
const sound=new Feedback({haptics:false});
let peer,room,holder=null,active=null,lastSeq=-1,lastSeen=0,lastView=null,pairLink='',audioReady=false,tvOutput=false,generation=0,pairReady=false;
setDoublePulse(side=>{if(!$('game').hidden&&!$('cabinet').classList.contains('link-paused'))sound.play('lamp-'+side);});
const full=createFullscreenControl({onState:s=>{$('fullscreen').textContent=s.active?'退出全螢幕':'全螢幕';send(s);},onBlocked:()=>{notice('手機要求全螢幕：請在筆電點一下下方「全螢幕」按鈕。');$('fullscreen').classList.add('needs-click');}});
$('version').textContent=`v${VERSION}`;
function status(text,online=false){$('cabinet').classList.toggle('link-paused',!online);$('connection').textContent=text;$('connection').className='connection '+(online?'online':'offline');}
function notice(text){$('tvNotice').textContent=text;$('tvNotice').hidden=!text;}
function send(message){if(active?.open)try{active.send(message);}catch{}}
function clearDisplay(){
 // 解除配對即清除舊玩家畫面；下一支手機尚未載入時不得短暫看見上位玩家積分。
 renderTV({credits:0,bet:0,totalBet:0,win:0,phase:'BET_INIT',mode:'formula',hand:[],result:null,rounds:0,doubles:0,doubleCard:null,doubleOutcome:null});
 for(const id of ['credits','tvBet','totalBet','win'])$(id).textContent='—';$('round').textContent='局數 —';$('stage').textContent='正在確認雲端牌局';
}
function end(){clearDisplay();mnemonic.update(null);active?.close();active=null;holder=null;lastView=null;lastSeq=-1;tvOutput=false;sound.setActive(false);$('game').hidden=true;$('pairing').hidden=false;$('end').hidden=true;notice('');}
async function refresh(){
  generation++;const gen=generation;pairReady=false;end();peer?.destroy();status('正在建立配對');$('pairMessage').textContent='';$('qr').textContent='正在連線…';$('pairLinkText').value='';
  room={room:randomHex(16),key:randomHex(),code:String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0'),expires:Date.now()+TTL,hardExpires:Date.now()+ROOM_TTL};
  try{peer=new RelayPeer('7pk-tv-'+room.room,{config:{ticket:{...room}}});}catch{status('連線功能無法啟動');$('pairMessage').textContent='無法準備雲端連線，請重新整理或更新瀏覽器。';return;}
  peer.on('open',()=>{if(gen!==generation)return;pairReady=true;room.expires=Date.now()+TTL;pairLink=ticketURL(room,location.href);$('pairLinkText').value=pairLink;const qr=qrcode(0,'M');qr.addData(pairLink);qr.make();$('qr').innerHTML=qr.createSvgTag({cellSize:4,margin:4,scalable:true});$('pairCode').textContent=room.code;status('等待手機配對');});
  peer.on('error',e=>{if(gen!==generation)return;status('連線暫不可用');$('pairMessage').textContent=`配對服務暫時無法連線，請按更新配對碼重試。${e.type==='network'?' 請檢查網路。':''}`;});
  peer.on('disconnected',()=>{if(gen!==generation)return;status('配對服務已斷線');if(!active?.open)$('pairMessage').textContent='請更新配對碼重試；不會影響正式遊戲。';});
  peer.on('connection',conn=>{
    if(!holder)$('pairMessage').textContent='收到手機連線要求，正在建立跨網路通道…';
    let accepted=false;const timeout=setTimeout(()=>{if(!accepted){conn.close();if(!holder)$('pairMessage').textContent='手機通道未完成，請在手機重新連線。';}},40000);
    conn.on('data',m=>{
      if(gen!==generation||!m||typeof m!=='object')return;
      if(!accepted){
        if(!canJoin(m,room,holder,Date.now())){try{conn.send({type:'rejected',message:'配對已過期、已被使用或驗證不符。'});}catch{}conn.close();return;}
        // 同一持有證明重連可接替舊通道；不同手機仍由 canJoin 與資料庫規則拒絕。
        if(active?.open&&active!==conn)active.close();
        holder={controller:m.controller,resume:m.resume};active=conn;accepted=true;clearTimeout(timeout);lastSeen=Date.now();room.key='';$('qr').replaceChildren();pairLink='';$('pairLinkText').value='';
        $('pairing').hidden=true;$('game').hidden=false;$('end').hidden=false;status('手機已連線',true);notice('等待手機同步牌面…');
        conn.send({type:'accepted',version:1,relayBatch:true,tvAudioReady:audioReady,fullscreen:full.state(),mnemonic:mnemonic.state()});void enableTVAudio(true);return;
      }
      if(conn!==active)return;
      if(Date.now()>=room.hardExpires){conn.send({type:'ended'});refresh();return;}
      lastSeen=Date.now();
      if(m.type==='ping'){sound.setActive(tvOutput);conn.send({type:'pong',tvAudioReady:audioReady,fullscreen:full.state(),mnemonic:mnemonic.state()});return;}
      if(m.type==='fullscreen'&&typeof m.enabled==='boolean'){void full.set(m.enabled);return;}
      if(m.type==='mnemonic'&&typeof m.enabled==='boolean'){mnemonic.set(m.enabled);return;}
      if(m.type==='cloud-status'){const messages={checking:'正在發牌／處理操作，請稍候…',quota:'Google 連線額度暫停，請稍後在手機手動確認。',offline:'雲端連線中斷，牌局已保留，請查看手機。',maintenance:'雲端服務維護中，請稍後再試。',uncertain:'操作結果尚待確認，請在手機按「確認上次操作」。',ready:''};if(Object.hasOwn(messages,m.status))notice(messages[m.status]);return;}
      if(m.type==='end'){refresh();return;}
      if(m.type==='effect'){if(['button','up','down'].includes(m.cue))sound.play(m.cue);return;}
      if(m.type==='audio'){
        // 音樂固定在電視；手機可另外選擇音效的播放裝置。
        tvOutput=audioReady;
        const safe={};for(const k of ['music','effects'])if(typeof m.settings?.[k]==='boolean')safe[k]=m.settings[k];for(const k of ['musicVolume','effectsVolume'])if(Number.isFinite(m.settings?.[k]))safe[k]=Math.max(0,Math.min(1,m.settings[k]));
        safe.effects=m.output==='tv'&&safe.effects===true;sound.save(safe);sound.setActive(tvOutput);return;
      }
      if(m.type==='frame'){
        if(!validFrame(m)){conn.send({type:'rejected',message:'牌面格式無效，請重新連線。'});return;}
        if(m.seq<lastSeq){conn.send({type:'ack',seq:lastSeq});return;}
        const newer=m.seq>lastSeq&&lastSeq>=0;lastSeq=m.seq;lastView=m.view;renderTV(m.view);
        if(Number.isInteger(m.challengeBp)&&m.challengeBp>=0&&m.challengeBp<=10000)$('modeBadge').textContent=(m.view.mode==='formula'?'帶牌 · ':'隨機 · ')+challengeLabel(m.challengeBp,Number.isInteger(m.scoreTier)?m.scoreTier:0);
        mnemonic.update(m.view.mode);notice('');status('手機已連線',true);
        if(newer&&['card','win','lose','collect','tie'].includes(m.cue))sound.play(m.cue);
        conn.send({type:'ack',seq:m.seq});
      }
    });
    conn.on('close',()=>{clearTimeout(timeout);if(active!==conn||gen!==generation)return;active=null;sound.setActive(false);status('手機已斷線');notice('手機已斷線，請在手機按「重新連線」；牌局暫停。');});
    conn.on('error',()=>{if(active===conn)conn.close();});
  });
}
$('refreshPair').onclick=refresh;
$('copyLink').onclick=async()=>{try{if(!pairLink||Date.now()>=room.expires)throw Error();await navigator.clipboard.writeText(pairLink);$('pairMessage').textContent='已複製，可貼到手機控制台的配對連結欄位。';}catch{$('pairMessage').textContent='無法複製，請掃描 QR Code；碼過期時先更新配對碼。';}};
$('fullscreen').onclick=()=>{$('fullscreen').classList.remove('needs-click');notice('');void full.set(!document.fullscreenElement);};
// 允許自動播放的電視直接開聲音；被瀏覽器攔下時保留本機手勢按鈕，不能假裝已啟用。
let audioPromptTimer;
async function enableTVAudio(automatic=false){
  clearTimeout(audioPromptTimer);
  if(automatic&&!audioReady)audioPromptTimer=setTimeout(()=>{if(!audioReady)$('tvSound').textContent='點一下啟用電視聲音';},600);
  const ready=await sound.unlock();clearTimeout(audioPromptTimer);audioReady=ready;
  $('tvSound').textContent=ready?'電視聲音已就緒':'點一下啟用電視聲音';
  tvOutput=ready&&!!active?.open;sound.setActive(tvOutput);send({type:'audio-ready',ready});
  if(ready&&!automatic)notice('電視聲音已啟用；配對後可用手機開關音樂、調整音量。');
}
$('tvSound').onclick=()=>enableTVAudio();
$('end').onclick=()=>{send({type:'ended'});refresh();};
  refresh();setInterval(()=>{if(!room)return;if(Date.now()>=room.hardExpires){refresh();return;}if(shouldRotatePairing(room,holder,pairReady)){void refresh();return;}if(!holder){const sec=Math.max(0,Math.ceil((room.expires-Date.now())/1000));$('expires').textContent=sec?`配對碼有效 ${sec} 秒`:'正在自動更新配對碼…';if(!sec){$('qr').textContent='配對碼已過期';$('pairLinkText').value='';}}else if(active&&Date.now()-lastSeen>15000){status('正在等候手機');sound.setActive(false);notice('手機連線暫停，請保持控制台在前景。');}},1000);
window.addEventListener('pagehide',()=>{sound.stop();active?.close();peer?.destroy();});

// 從瀏覽器上一頁快取恢復時，重建已於 pagehide 關閉的雲端訂閱與配對。
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});

mountUpdates(document.querySelector('.tv-heading'),()=>!holder&&!active&&pairReady,()=>!room||room.expires-Date.now()>30000);
