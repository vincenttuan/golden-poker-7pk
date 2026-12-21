import {mountUpdates} from './client-update.js?v=2.3.0';
import {mountChallenge} from './challenge-panel.js?v=2';
import {createArcadeAuth} from './arcade-auth.js?v=2.1.1';
import {createPresence} from './presence.js?v=2.1.1';
import {setupCheatSheet} from './cheat-sheet.js?v=2.1.1';
import {PAYTABLE,MAX_BET,freshState,isStage,taiwanDate,evaluateVisible} from './engine.js?v=2.1.1';
import {LocalGameService} from './game-service.js?v=2.1.1';
import {CloudGameService} from './secure-service.js?v=2.3.0';
import {createUsageNotice} from './arcade-usage.js?v=1';
import {serviceConfig} from './service-config.js?v=2.1.1';
import {ArcadeSound} from './sound.js?v=2.1.1';
import {cardMarkup} from './cards.js?v=2.1.1';
import {animateCollection,collectionTiming,withCollectionFeedback} from './collection.js?v=2.1.1';
import {setupLeaderboard,TrialLeaderboardSync,VerifiedLeaderboardSync} from './leaderboard.js?v=2.1.1';
const $=id=>document.getElementById(id),number=n=>n.toLocaleString('en-US');
const sound=new ArcadeSound(),standalone=document.documentElement.dataset.standalone==='true';
let state=freshState(),service=null,user=null,busy=false,session=0,unsubscribe=null,notice=null,masked=new Set(),collection=null,collectionController=null,authAPI=null,auth=null,arcadeAuth=null,loginPending=false;
let rankingSync=null,stateLoaded=false,dbAPI=null,database=null,presence=null,stopPresence=null,bootFailed=false;
const cloudMode=serviceConfig.mode==='cloud'&&!standalone;
const cheatSheet=setupCheatSheet({document});
$('cheatSheetButton').onclick=()=>cheatSheet.toggle();
const leaderboard=setupLeaderboard({document,onVisibility:()=>syncRanking()});
function syncRanking(){stopPresence?.();stopPresence=null;if(cloudMode&&user?.email==='vincenttuan@gmail.com'&&user.emailVerified&&leaderboard.open&&!document.hidden&&dbAPI){stopPresence=dbAPI.onValue(dbAPI.ref(database,'presence'),s=>leaderboard.presence(s.val()||{}),()=>leaderboard.presence(null));}rankingSync?.watch(leaderboard.open&&!document.hidden,entries=>leaderboard.update(entries),()=>leaderboard.update(null,'排行榜暫時無法讀取，請稍後重試。'));}
function publishRanking(){if(user&&service&&stateLoaded&&rankingSync)rankingSync.publish(user,state);}
let preferences={};try{preferences=JSON.parse(localStorage.getItem('7pk-preferences')||'{}');}catch{}
sound.enabled=preferences.sound!==false;sound.musicEnabled=preferences.music!==false;sound.volume=Number.isFinite(preferences.volume)?Math.max(0,Math.min(1,preferences.volume)):.32;
if(preferences.crt===false)$('screen').classList.remove('crt');
const account=document.createElement('div');account.className='account-bar';account.innerHTML='<span class="account-name" id="accountName">正在開啟牌桌…</span><div class="account-buttons"><button id="retryButton" hidden>確認上次操作</button><button id="dailyButton" disabled>每日 ＋150</button><button id="loginButton" disabled>Google 登入</button><button id="logoutButton" hidden>三款一起登出</button></div>';
document.querySelector('.marquee').after(account);
const usageContainer=document.createElement('div');document.querySelector('.control-deck').after(usageContainer);
const usageNotice=createUsageNotice({container:usageContainer,gameId:'golden-poker-7pk',getAccountKey:()=>user?.providerData?.find(p=>p.providerId==='google.com')?.uid});
const setup=document.createElement('div');setup.className='game-settings';setup.innerHTML='<label>發牌 <select id="dealMode" aria-label="發牌模式"><option value="formula">傳統帶牌公式</option><option value="random">隨機發牌</option></select></label><span id="formulaInfo">正在確認牌局…</span>';
document.querySelector('.screen-top').after(setup);
const challenge=mountChallenge(setup);
document.querySelector('.screen-rule').innerHTML='兩對起獎 · 雙鬼百搭';
document.querySelector('.cabinet-footer>span:first-child').innerHTML=cloudMode?'<i></i> 雲端驗證・虛擬積分':'<i></i> 單機試玩・虛擬積分';
const ready=()=>state.phase==='BET_INIT'||(state.phase==='SHOWDOWN'&&state.win===0);
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait=ms=>new Promise(r=>setTimeout(r,reduced()?0:ms));
function savePreferences(){try{localStorage.setItem('7pk-preferences',JSON.stringify({sound:sound.enabled,music:sound.musicEnabled,volume:sound.volume,crt:$('screen').classList.contains('crt')}));}catch{}}
sound.onMusicState=status=>{$('musicButton').dataset.state=status;};
function renderSound(){for(const [id,enabled,label] of [['soundButton',sound.enabled,'音效'],['musicButton',sound.musicEnabled,'音樂']]){$(id).setAttribute('aria-pressed',String(enabled));$(id).querySelector('span').textContent=label+' '+(enabled?'開':'關');}$('volume').value=Math.round(sound.volume*100);$('volumeValue').value=Math.round(sound.volume*100)+'%';$('crtButton').setAttribute('aria-pressed',String($('screen').classList.contains('crt')));sound.syncMusic();}
function message(){
 if(notice)return notice;if(!service)return ['正在開啟牌桌','請稍候'];
 if(collection)return ['得分入袋中',`收分速度 ×${collection.speed}`];
 if(busy)return [stateLoaded?'正在確認操作…':'正在載入雲端存檔…','連線逾時後可安全重試'];
 if(service.quota?.remainingMs()>0)return ['Google 連線額度暫停','積分與牌局已保留，稍後再手動確認'];
 if(cloudMode&&service.connected===false)return ['連線中斷・正在重新連接','已保留牌局，連線恢復後可繼續'];
 if(state.phase==='DOUBLE')return [state.doubleOutcome==='tie'?'開出 7・平手重猜':'請猜大或小',`小 A、2～6 · 大 8～K · 已過 ${state.doubles}/5 關`];
 if(isStage(state))return [`第 ${state.phase.slice(-1)} 次決策・加注或繼續`,state.credits>=state.bet?`加注 ＋${number(state.bet)} 分，或不加注繼續 · 第 2 張結算翻開`:'餘額不足加注，仍可按「不加注」繼續'];
 if(state.win>0)return [state.doubleOutcome==='win'?'猜中了！得分翻倍':`${state.result.name}！`,state.doubles>=5?'已完成五關，請收分':'直接按「大／小」比倍，或按收分入袋'];
 if(state.doubleOutcome==='lose')return ['比倍未猜中・獎金歸零','按發牌開始下一局'];
 if(state.phase==='SHOWDOWN')return [state.result?.multiplier? '本局已收分':'未達兩對・再接再厲','最佳五張已標示，按發牌開始下一局'];
 return ['金撲克 7PK・請按發牌','3 → 5 → 6 → 7 張・三次加注決策'];
}
function renderMeters(){const confirmed=!cloudMode||stateLoaded;$('credits').textContent=confirmed?number(collection?.credits??state.credits):'—';$('win').textContent=confirmed?number(collection?.win??state.win):'—';$('bet').textContent=confirmed?number(state.totalBet):'—';$('doubleStake').textContent=confirmed?number(state.win):'—';}
function render(){
 const quotaWait=service?.quota?.remainingMs()||0;
 const live=!!service&&stateLoaded&&service.enabled&&service.connected!==false&&!quotaWait&&!service.pending&&!loginPending&&!busy,canDeal=live&&ready(),stage=isStage(state),showDouble=state.phase==='DOUBLE'||state.doubleCard!==null||masked.has('guess');
 challenge.update(state,ready(),cloudMode&&stateLoaded,service?.status?.dealRates);
 const randomLabel='隨機發牌';
 $('dealMode').querySelector('[value="random"]').textContent=randomLabel;
 cheatSheet.update({hand:state.hand.map((c,i)=>masked.has(i)?null:c),mode:ready()?$('dealMode').value:state.mode,formula:state.formula,exact:state.formulaRules===2});
 renderMeters();const [title,subtitle]=message();$('message').textContent=title;$('submessage').textContent=subtitle;
 // 即時牌型僅使用已公開的牌，不讓賠率表洩漏第二張暗牌。
 let currentResult=state.result;
 if(stage)currentResult=evaluateVisible(state.hand);
 for(const [id,rows] of [['payoutLeft',PAYTABLE.slice(0,5)],['payoutRight',PAYTABLE.slice(5)]])$(id).innerHTML=rows.map(p=>`<div class="payout-row ${!busy&&currentResult?.id===p.id?'active':''}"><span>${p.name}</span><strong>${p.multiplier}<small>×</small></strong></div>`).join('');
 const best=new Set(state.result?.indices||[]);
 $('cards').innerHTML=Array.from({length:7},(_,i)=>{const card=state.hand[i],back=card==null||masked.has(i),settled=!!state.result&&!busy;return `<div class="card-slot ${settled?(best.has(i)?'best-card':'unused-card'):''}"><span class="position-number">${i+1}${i===1&&stage?' · 暗牌':''}</span>${cardMarkup(card??0,{back})}<div class="hold-indicator">${settled?(best.has(i)?'最佳':'未採用'):i<state.hand.length?(i===1&&stage?'結算翻開':'已發'):'待發'}</div></div>`;}).join('');
 $('cards').hidden=showDouble;$('doublePanel').hidden=!showDouble;$('doubleCard').innerHTML=cardMarkup(state.doubleCard??0,{back:state.doubleCard===null||masked.has('guess')});
 const step={BET_INIT:0,STAGE_1:1,STAGE_2:2,STAGE_3:3,SHOWDOWN:4,DOUBLE:4}[state.phase];
 $('stageTrack').innerHTML=['3 張 · 暗 1','5 張 · 暗 1','6 張 · 暗 1','7 張 · 對獎'].map((label,i)=>`<span class="${step===i+1?'current':step>i+1?'done':''}">${label}</span>`).join('');
 $('raiseButton').disabled=!live||!stage||state.credits<state.bet;$('raiseAmount').textContent='加注 ＋'+number(state.bet);$('raiseButton').hidden=!stage;$('betSteps').hidden=stage;
 $('betHint').textContent=stage?'本局底注已鎖定':'下一局沿用底注';
 $('startButton').disabled=(cloudMode&&ready()&&!challenge.ready)||!live||(!stage&&!ready())||(!stage&&state.credits<=0);$('startButton').querySelector('strong').textContent=stage?'不加注':'發 牌';
 $('collectButton').disabled=!live||state.win<=0;
 $('smallButton').disabled=$('bigButton').disabled=!live||!['SHOWDOWN','DOUBLE'].includes(state.phase)||state.win<=0||state.doubles>=5;
 $('anteInput').disabled=$('dealMode').disabled=$('betUp').disabled=$('betDown').disabled=!canDeal;
 $('dailyButton').disabled=!canDeal||state.lastDaily===taiwanDate();$('dailyButton').textContent=state.lastDaily===taiwanDate()?'今日已領':'每日 ＋150';
 $('logoutButton').hidden=!user;$('logoutButton').disabled=busy||loginPending;$('loginButton').hidden=!!user||standalone;
 $('accountName').textContent=user?user.displayName||'Google 玩家':cloudMode?'尚未登入':'離線練習';
 $('formulaInfo').textContent=ready()?($('dealMode').value==='formula'?'傳統帶牌公式（本作自訂） · 每局隨機一帶／二帶':randomLabel+' · 54 張牌'):state.formula?`本局${state.formula===1?'一帶':'二帶'} · 1→5 / 2→6 / 3→7`:randomLabel+' · 54 張牌';
 $('roundInfo').textContent='局數 '+(cloudMode&&!stateLoaded?'—':String(state.rounds).padStart(4,'0'));$('bottomHint').textContent='Space 發牌／不加注 · Enter 加注';
 $('retryButton').hidden=!bootFailed&&!(cloudMode&&user&&(!stateLoaded||service?.pending||service?.connected===false||quotaWait));$('retryButton').disabled=busy;
 $('retryButton').textContent=bootFailed?'重新載入':service?.pending?'確認上次操作':quotaWait?'稍後手動確認':'重新連線';
 $('saveStatus').textContent=cloudMode?(quotaWait?'Google 額度暫停・稍後手動確認':user&&service?.connected===false?'雲端重新連線中':'雲端驗證模式'):service?.persistent?'單機版・此瀏覽器自動存檔':'正在開啟本機存檔';
 $('screen').classList.toggle('is-collecting',!!collection);
}
async function selectSession(nextUser){
 challenge.reset();const token=++session;stateLoaded=false;presence?.close();presence=null;collectionController?.abort();collection=null;service?.dispose();unsubscribe?.();service=null;user=nextUser;usageNotice.refresh();rankingSync?.session(user);leaderboard.session(user);syncRanking();state=freshState();notice=null;busy=true;render();
 if(cloudMode&&!nextUser){busy=false;notice=['請先登入 Google','雲端保存牌局與積分・首次 500 分'];render();return;}
 try{
   const next=cloudMode&&nextUser?new CloudGameService(nextUser,{api:dbAPI,db:database,onUsage:value=>{if(token===session)return usageNotice.observe(value);}}):new LocalGameService(nextUser?.uid||'guest');
   service=next;unsubscribe=service.subscribe(s=>{if(token!==session||busy)return;if(s&&s.revision>=state.revision){state=s;stateLoaded=true;publishRanking();notice=null;}render();});if(cloudMode&&user)presence=createPresence(dbAPI,database,user.uid);const saved=await next.load();if(token!==session){next.dispose();return;}state=saved;stateLoaded=true;$('anteInput').value=Math.min(state.bet,state.credits)||10;$('dealMode').value=ready()?freshState().mode:state.mode;
   publishRanking();
 }catch(e){if(token===session)notice=['無法開啟存檔',e.message];}
 finally{if(token===session){busy=false;render();}}
}
async function execute(action,payload={}){
 if(busy||!service)return;const token=session,old=state;busy=true;notice=null;void sound.unlock();sound.play('button');
 if(action==='guess')masked.add('guess');render();
 try{
   const confirm=()=>service.execute(action,payload,old.revision);let next;
   if(action==='collect'){
     collectionController=new AbortController();collection={win:old.win,credits:old.credits,speed:collectionTiming(old.win).speed};
     next=await withCollectionFeedback({confirm,controller:collectionController,animate:signal=>{
       if(document.hidden||reduced()||signal.aborted)return;
       let last=0;return animateCollection({amount:old.win,credits:old.credits,signal,onStep:v=>{if(token!==session)return;collection={...collection,...v};renderMeters();if(performance.now()-last>60){sound.play('count');last=performance.now();}}});
     },onWaiting:()=>{}});collection=null;collectionController=null;
   }else next=await confirm();
   if(token!==session)return;state=next;stateLoaded=true;publishRanking();
   if(action==='deal'||action==='advance'){
     const indices=action==='deal'?[0,1,2]:Array.from({length:state.hand.length-old.hand.length},(_,i)=>i+old.hand.length);
     if(action==='advance'&&state.phase==='SHOWDOWN')indices.unshift(1);
     masked=new Set(indices);render();for(const i of indices){await wait(110);if(token!==session)return;masked.delete(i);sound.play('card');render();}
   }
   if(action==='guess'){await wait(300);sound.play(state.doubleOutcome==='win'?'win':state.doubleOutcome==='tie'?'button':'lose');}
   if(action==='advance'&&state.result)sound.play(state.win?(state.result.multiplier>=40?'jackpot':'win'):'lose');
   if(action==='collect'){sound.play('collect');notice=[`已收分 ＋${number(old.win)}`,cloudMode&&user?'已由雲端確認入帳，繼續下一局':'已保存在此瀏覽器，繼續下一局'];}
   if(action==='daily'){sound.play('coin');notice=['每日獎勵 ＋150 分','台灣時間 00:00 換日'];}
   if(ready())$('anteInput').value=Math.min(state.bet,state.credits)||10;
 }catch(e){if(token!==session)return;notice=['操作未完成',e.message];if(service?.latest){state=service.latest;stateLoaded=true;}}
 finally{if(token===session){busy=false;masked.clear();collection=null;collectionController=null;render();}}
}
$('retryButton').onclick=()=>bootFailed?location.reload():execute('load');
$('dealMode').onchange=()=>render();
function start(){if($('startButton').disabled)return;if(isStage(state))void execute('advance',{raise:false});else void execute('deal',{bet:Number($('anteInput').value),mode:$('dealMode').value,...challenge.payload()});}
$('startButton').onclick=start;$('raiseButton').onclick=()=>execute('advance',{raise:true});$('collectButton').onclick=()=>execute('collect');$('smallButton').onclick=()=>execute('guess',{choice:'small'});$('bigButton').onclick=()=>execute('guess',{choice:'big'});$('dailyButton').onclick=()=>execute('daily');
for(const [id,delta] of [['betDown',-10],['betUp',10]])$(id).onclick=()=>{$('anteInput').value=Math.max(1,Math.min(MAX_BET,state.credits,Number($('anteInput').value)+delta));};
$('soundButton').onclick=async()=>{sound.enabled=!sound.enabled;await sound.unlock();savePreferences();renderSound();};$('musicButton').onclick=async()=>{sound.musicEnabled=!sound.musicEnabled;await sound.unlock();savePreferences();renderSound();};
$('crtButton').onclick=()=>{$('screen').classList.toggle('crt');savePreferences();renderSound();};$('volume').oninput=e=>{sound.volume=Number(e.target.value)/100;savePreferences();renderSound();};$('testSound').onclick=async()=>{await sound.unlock();sound.play('win');};
$('helpButton').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
$('fullscreenButton').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{notice=['無法切換全螢幕','可繼續遊玩'];render();}};
$('laterLogin').onclick=()=>$('loginDialog').close();$('loginButton').onclick=()=>$('loginDialog').showModal();
$('welcomeLogin').onclick=()=>{
 if(!auth||loginPending)return;if(/Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent)){$('loginStatus').textContent='請在 Chrome／Safari 開啟後登入。';return;}
 loginPending=true;$('welcomeLogin').disabled=true;$('loginStatus').textContent='請在 Google 視窗選擇帳號；將同步三款遊戲。';render();
 arcadeAuth.signIn().then(()=>{notice=['三款遊戲已登入','可從上方切換遊戲，積分各自保存'];render();}).catch(e=>{const message=e.code==='auth/popup-blocked'?'請允許開啟登入視窗。':e.code==='auth/popup-closed-by-user'?'登入已取消，可再試一次。':e.message;const details=(e.details||[]).map(item=>`${item.title}：${item.code}`).join('；');$('loginStatus').textContent=message+(details?`（${details}）`:'');notice=['登入同步未完成',$('loginStatus').textContent];render();}).finally(()=>{loginPending=false;$('welcomeLogin').disabled=false;render();});
};
$('logoutButton').onclick=async()=>{try{await arcadeAuth.signOutAll();}catch(e){notice=['登出未完成',e.message];render();}};
document.addEventListener('keydown',e=>{
 if(e.key.toLowerCase()==='h'&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!document.querySelector('dialog[open]')&&!document.activeElement?.isContentEditable&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){e.preventDefault();cheatSheet.toggle();return;}
 if(document.querySelector('dialog[open],.client-notice :focus,.tier-bar :focus')||e.repeat||e.ctrlKey||e.altKey||e.metaKey||$('helpDialog').open||$('loginDialog').open||$('leaderboardDialog').open||['INPUT','SELECT','TEXTAREA','BUTTON'].includes(document.activeElement?.tagName))return;
 const key=e.key.toLowerCase(),id={enter:'raiseButton',c:'collectButton',arrowleft:'smallButton',arrowright:'bigButton',m:'soundButton'}[key];
 if(key===' '){e.preventDefault();start();}else if(id){e.preventDefault();$(id).click();}
});
document.addEventListener('pointerdown',()=>{void sound.unlock();});document.addEventListener('keydown',()=>{void sound.unlock();},{once:true});
document.addEventListener('visibilitychange',()=>{sound.syncMusic();syncRanking();if(document.hidden)collectionController?.abort();else render();});window.addEventListener('pagehide',()=>{collectionController?.abort();sound.stopMusic();rankingSync?.watch(false);stopPresence?.();presence?.close();});
async function boot(){
 renderSound();await selectSession(null);if(standalone){$('leaderboardStatus').textContent='離線單檔版不連接排行榜，請在網站以 Google 登入查看。';return;}
 try{
   let timer;const sdkTimeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('登入元件載入逾時，請確認網路後重新載入。')),15000);});
   const [appSdk,api,databaseSdk]=await Promise.race([Promise.all([import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js'),import('https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js')]),sdkTimeout]).finally(()=>clearTimeout(timer));
   authAPI=api;arcadeAuth=await createArcadeAuth({appSdk,authSdk:api,gameId:'golden-poker-7pk',migrateLegacyDefault:true,onSyncStatus:({status})=>{if(status==='syncing'){notice=['正在同步三款遊戲登入','完成後即可切換遊戲'];render();}}});
   const {app}=arcadeAuth;auth=arcadeAuth.auth;$('loginButton').disabled=$('welcomeLogin').disabled=false;
   dbAPI=databaseSdk;database=dbAPI.getDatabase(app);
   rankingSync=cloudMode?new VerifiedLeaderboardSync(dbAPI,database):new TrialLeaderboardSync(dbAPI,database);rankingSync.session(user);syncRanking();publishRanking();
   api.onAuthStateChanged(auth,async u=>{if(u){$('loginDialog').close();await selectSession(u);}else{if(user)await selectSession(null);$('loginStatus').textContent=cloudMode?'Google 登入使用獨立雲端積分，單機成績不匯入。':'Google 帳號分開保存本機進度；也可先單機試玩。';if(!$('loginDialog').open)$('loginDialog').showModal();}});
 }catch(e){bootFailed=true;$('loginButton').disabled=true;$('loginButton').textContent='登入暫不可用';$('loginStatus').textContent=e.message||'無法連接 Google，請確認網路後重新載入。';notice=['連線尚未完成',$('loginStatus').textContent];render();}
}
mountUpdates(document.querySelector('.topbar'),()=>stateLoaded&&ready()&&!busy&&!loginPending&&!service?.pending&&service?.connected!==false,()=>$('cheatSheetPanel').hidden&&Number($('anteInput').value)===(Math.min(state.bet,state.credits)||10)&&$('dealMode').value===state.mode);
void boot();
