// Generated; edit server sources, then run node scripts/build-apps-script.mjs
// 金撲克 7PK：純函式狀態機；同一套動作可移至可信任伺服器執行。
const PAYTABLE=[
 {id:'royal',name:'同花大順',multiplier:500,rank:9},
 {id:'five',name:'五梅',multiplier:250,rank:8},
 {id:'straightFlush',name:'同花順',multiplier:100,rank:7},
 {id:'four',name:'四條／鐵支',multiplier:40,rank:6},
 {id:'fullHouse',name:'葫蘆',multiplier:10,rank:5},
 {id:'flush',name:'同花',multiplier:7,rank:4},
 {id:'straight',name:'順子',multiplier:5,rank:3},
 {id:'threeThrees',name:'賭神三條3',multiplier:15,rank:2},
 {id:'three',name:'三條',multiplier:3,rank:2},
 {id:'twoPair',name:'兩對',multiplier:2,rank:1}
];
const MAX_BET=1000000,MAX_CREDITS=Number.MAX_SAFE_INTEGER-64000000200;
const STAGES=['STAGE_1','STAGE_2','STAGE_3'];
const isStage=s=>STAGES.includes(s.phase);
const cardOK=c=>Number.isInteger(c)&&c>=0&&c<54;
function compare(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d;}return 0;}
function rankFive(ranks,flush,pureThrees){
 const counts=new Map();for(const r of ranks)counts.set(r,(counts.get(r)||0)+1);
 const groups=[...counts].sort((a,b)=>b[1]-a[1]||b[0]-a[0]);
 const sorted=[...counts.keys()].sort((a,b)=>b-a);
 const straight=sorted.length===5?(sorted[0]-sorted[4]===4?sorted[0]:sorted.join(',')==='14,5,4,3,2'?5:0):0;
 // 鬼牌可補五梅；同花必須五個不同點數，避免同一實體牌重複。
 flush=flush&&counts.size===5;
 let id,vector;
 if(flush&&straight===14){id='royal';vector=[9,14];}
 else if(groups[0][1]===5){id='five';vector=[8,groups[0][0]];}
 else if(flush&&straight){id='straightFlush';vector=[7,straight];}
 else if(groups[0][1]===4){id='four';vector=[6,...groups.map(x=>x[0])];}
 else if(groups[0][1]===3&&groups[1][1]===2){id='fullHouse';vector=[5,...groups.map(x=>x[0])];}
 else if(flush){id='flush';vector=[4,...sorted];}
 else if(straight){id='straight';vector=[3,straight];}
 else if(groups[0][1]===3){id=groups[0][0]===3&&pureThrees?'threeThrees':'three';vector=[2,...groups.map(x=>x[0])];}
 else if(groups[0][1]===2&&groups[1][1]===2){id='twoPair';vector=[1,...groups.map(x=>x[0])];}
 else {id='none';vector=[groups[0][1]===2?0:-1,...groups.map(x=>x[0])];}
 return {...(PAYTABLE.find(p=>p.id===id)||{id:'none',name:groups[0][1]===2?'一對・未中獎':'散牌・未中獎',multiplier:0,rank:-1}),vector};
}
function evaluateFive(hand){
 if(hand.length!==5||new Set(hand).size!==5||hand.some(c=>!cardOK(c)))throw new Error('Invalid hand');
 const natural=hand.filter(c=>c<52),wild=5-natural.length,ranks=natural.map(c=>c%13+2);
 const flush=natural.every(c=>Math.floor(c/13)===Math.floor(natural[0]/13));
 const pureThrees=natural.filter(c=>c%13===1).length===3;
 let best=null;
 // 每個鬼牌只枚舉 13 個點數；花色能否成同花由自然牌決定。
 // 最多 13² 次，不必暴力枚舉 52² 種花色替身。
 function visit(remaining,assigned){if(remaining){for(let r=2;r<=14;r++)visit(remaining-1,[...assigned,r]);return;}
   const result=rankFive([...ranks,...assigned],flush,pureThrees);
   if(!best||compare(result.vector,best.vector)>0)best={...result,jokerRanks:assigned};
 }visit(wild,[]);return best;
}
function evaluate(hand){
 if(hand.length!==7||new Set(hand).size!==7||hand.some(c=>!cardOK(c)))throw new Error('Invalid seven-card hand');
 let best=null;
 // 7 選 5 共 21 組。按正式牌型階級與踢腳點數比較，不按獎金比較。
 for(let a=0;a<7;a++)for(let b=a+1;b<7;b++){
   const indices=[0,1,2,3,4,5,6].filter(i=>i!==a&&i!==b),cards=indices.map(i=>hand[i]);
   const result=evaluateFive(cards),natural=cards.filter(c=>c<52).length;
   const order=best?compare(result.vector,best.vector):1;
   if(order>0||(order===0&&natural>best.natural))best={...result,indices,cards,natural};
 }return best;
}
function evaluateVisible(hand){
 const cards=hand.filter(c=>c!==null);if(cards.length===5)return evaluateFive(cards);
 const counts=new Map();for(const c of cards.filter(c=>c<52)){const r=c%13+2;counts.set(r,(counts.get(r)||0)+1);}
 const wild=cards.filter(c=>c>=52).length,groups=[...counts.values()].sort((a,b)=>b-a);
 let id=null;
 if(cards.length>=4&&(groups[0]||0)+wild>=4)id='four';
 else if(cards.length>=3&&(groups[0]||0)+wild>=3)id=counts.get(3)===3?'threeThrees':'three';
 else if(cards.length>=4&&((groups[0]===2&&groups[1]===2)||(groups[0]===2&&wild>=1)||wild>=2))id='twoPair';
 return PAYTABLE.find(p=>p.id===id)||null;
}
function randomInt(n){const a=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;do{crypto.getRandomValues(a);}while(a[0]>=limit);return a[0]%n;}
function shuffledDeck(){const deck=Array.from({length:54},(_,i)=>i);for(let i=53;i>0;i--){const j=randomInt(i+1);[deck[i],deck[j]]=[deck[j],deck[i]];}return deck;}
function formulaTarget(card,times){
 // A=1、J=11、Q=12、K=13；0 餘數視為 K。鬼牌先映射 A／K。
 let rank=card<52?(card%13===12?1:card%13+2):(card===52?1:13),suit=card<52?Math.floor(card/13):0;
 const nextSuit=[1,3,0,2]; // 黑桃 → 紅心 → 方塊 → 梅花 → 黑桃
 for(let i=0;i<times;i++){rank=(rank*2)%13||13;suit=nextSuit[suit];}
 return suit*13+(rank===1?12:rank-2);
}
function formulaDeck(deck,times){
 if(![1,2].includes(times)||deck.length!==54||new Set(deck).size!==54||deck.some(c=>!cardOK(c)))throw new Error('Invalid formula deck');
 // 先依洗牌順序挑三張主牌，同時預留它們精確帶出的牌。
 // 若主牌或目標與已選牌衝突，跳過這張主牌；不改變口訣目標的點數／花色。
 const sources=[],targets=[],used=new Set();
 for(const card of deck){
   const target=formulaTarget(card,times);
   if(card===target||used.has(card)||used.has(target))continue;
   sources.push(card);targets.push(target);used.add(card);used.add(target);
   if(sources.length===3)break;
 }
 if(sources.length!==3)throw new Error('Unable to reserve formula cards');
 // 第 4 格只從未佔用的隨機牌堆取牌，不能搶走第 5～7 格的預留牌。
 const electronic=deck.find(card=>!used.has(card));used.add(electronic);
 return [...sources,electronic,...targets,...deck.filter(card=>!used.has(card))];
}
function freshState(){return {version:1,game:'7pk',revision:0,credits:500,bet:10,totalBet:0,phase:'BET_INIT',mode:'formula',formula:null,hand:[],deck:[],win:0,result:null,rounds:0,doubles:0,doubleCard:null,doubleOutcome:null,lastDaily:''};}
const taiwanDate=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
function validSaved(s){
 if(!s||s.version!==1||s.game!=='7pk'||!['BET_INIT',...STAGES,'SHOWDOWN','DOUBLE'].includes(s.phase)||!['random','formula'].includes(s.mode))return false;
 if(!['revision','credits','totalBet','win','rounds','doubles'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)||s.credits>MAX_CREDITS||s.doubles>5||!Number.isSafeInteger(s.bet)||s.bet<1||s.bet>MAX_BET)return false;
 if(!Array.isArray(s.hand)||!Array.isArray(s.deck))return false;
 const all=[...s.hand,...s.deck];if(all.some(c=>!cardOK(c))||new Set(all).size!==all.length)return false;
 const n={STAGE_1:3,STAGE_2:5,STAGE_3:6,SHOWDOWN:7,DOUBLE:7}[s.phase];
 if(n&&(s.hand.length!==n||all.length!==54||s.totalBet<s.bet||s.totalBet>s.bet*4||s.totalBet%s.bet!==0))return false;
 if(s.phase==='BET_INIT'&&s.hand.length!==0)return false;
 if(isStage(s)&&s.win!==0)return false;
 if(s.phase==='DOUBLE'&&s.win<=0)return false;
 return typeof s.lastDaily==='string';
}
function reduceAction(s,action,payload={},random={}){
 if(!validSaved(s))throw new Error('存檔格式異常，請聯絡開發者。');
 if(action==='daily'){
   if(!(s.phase==='BET_INIT'||(s.phase==='SHOWDOWN'&&s.win===0)))throw new Error('請先完成本局。');
   const today=taiwanDate(random.now);if(s.lastDaily===today)throw new Error('今天已經領過。');
   if(s.credits>MAX_CREDITS-150)throw new Error('積分已達上限。');
   return {...s,credits:s.credits+150,lastDaily:today};
 }
 if(action==='deal'){
   if(!(s.phase==='BET_INIT'||(s.phase==='SHOWDOWN'&&s.win===0)))throw new Error('請先完成本局並收分。');
   const bet=payload.bet??s.bet,mode=payload.mode??s.mode;
   if(!Number.isSafeInteger(bet)||bet<1||bet>MAX_BET||bet>s.credits||!['random','formula'].includes(mode))throw new Error('底注或餘額不正確。');
   let deck=random.deck?[...random.deck]:shuffledDeck();
   if(deck.length!==54||new Set(deck).size!==54||deck.some(c=>!cardOK(c)))throw new Error('Invalid deck');
   const formula=mode==='formula'?(random.formula??randomInt(2)+1):null;
   if(formula!==null&&![1,2].includes(formula))throw new Error('Invalid formula');
   if(formula)deck=formulaDeck(deck,formula);
   return {...s,credits:s.credits-bet,bet,totalBet:bet,mode,formula,formulaRules:formula?2:null,hand:deck.slice(0,3),deck:deck.slice(3),phase:'STAGE_1',win:0,result:null,doubles:0,doubleCard:null,doubleOutcome:null};
 }
 if(action==='advance'){
   if(!isStage(s)||typeof payload.raise!=='boolean')throw new Error('目前不能發下一階段。');
   const amount=payload.raise?s.bet:0;if(amount>s.credits)throw new Error('積分不足，可選不加注繼續。');
   const count=s.phase==='STAGE_1'?2:1,hand=[...s.hand,...s.deck.slice(0,count)],totalBet=s.totalBet+amount;
   const phase=s.phase==='STAGE_1'?'STAGE_2':s.phase==='STAGE_2'?'STAGE_3':'SHOWDOWN';
   const result=phase==='SHOWDOWN'?evaluate(hand):null;
   return {...s,credits:s.credits-amount,totalBet,hand,deck:s.deck.slice(count),phase,result,win:result?totalBet*result.multiplier:0,rounds:s.rounds+(result?1:0)};
 }
 if(action==='collect'){
   if(!['SHOWDOWN','DOUBLE'].includes(s.phase)||s.win<=0)throw new Error('目前沒有可收取的得分。');
   if(s.credits+s.win>MAX_CREDITS)throw new Error('積分已達上限，請聯絡開發者。');
   return {...s,credits:s.credits+s.win,win:0,phase:'SHOWDOWN',doubleCard:null,doubleOutcome:null};
 }
 if(action==='double'){
   if(s.phase!=='SHOWDOWN'||s.win<=0||s.doubles>=5)throw new Error('目前不能比倍。');
   return {...s,phase:'DOUBLE',doubleCard:null,doubleOutcome:null};
 }
 if(action==='guess'){
   // 中獎後可直接猜大小，一筆動作完成進入比倍與結算，避免額外點擊／重複提交。
   if(!['SHOWDOWN','DOUBLE'].includes(s.phase)||s.win<=0||s.doubles>=5||!['big','small'].includes(payload.choice))throw new Error('目前不能猜大小。');
   const card=random.card??randomInt(52);if(!Number.isInteger(card)||card<0||card>=52)throw new Error('Invalid double card');
   const rank=card%13+2;if(rank===7)return {...s,phase:'DOUBLE',doubleCard:card,doubleOutcome:'tie'}; // 7 平手，不扣關數
   const success=payload.choice===(rank>=8&&rank<=13?'big':'small');
   return {...s,win:success?s.win*2:0,phase:'SHOWDOWN',doubles:s.doubles+1,doubleCard:card,doubleOutcome:success?'win':'lose'};
 }
 throw new Error('不支援的操作。');
}
// UI 只收到可顯示狀態；未翻暗牌與剩餘牌堆不傳給畫面。
// 單機仍可被使用者修改，這不是防作弊保證。
function publicState(s){const {deck,...view}=s;return {...structuredClone(view),hand:s.hand.map((c,i)=>isStage(s)&&i===1?null:c)};}

// 正式版公開規則，與 Apps Script 共用。所有百分比以發牌前的積分計算。
const challengeTiers=[
 [10000000,10,'高手','1,000 萬'],
 [50000000,20,'大師','5,000 萬'],
 [200000000,50,'賭王','2 億'],
 [2000000000,80,'賭神','20 億']
];
const defaultRates={revision:0,challenge:[10,20,50,80]};
function validRates(v){
 const percent=x=>Number.isInteger(x)&&x>=0&&x<=100;
 return !!v&&Number.isSafeInteger(v.revision)&&v.revision>=0&&
  Array.isArray(v.challenge)&&v.challenge.length===4&&[0,1,2,3].every(i=>percent(v.challenge[i])&&(!i||v.challenge[i]>=v.challenge[i-1]));
}
function challengeRate(credits,curve=defaultRates.challenge){
 if(!Number.isSafeInteger(credits)||credits<challengeTiers[0][0])return 0;
 for(let i=1;i<challengeTiers.length;i++){
  const end=challengeTiers[i][0],start=challengeTiers[i-1][0];
  if(credits<end)return curve[i-1]*100+Math.floor((credits-start)*(curve[i]-curve[i-1])*100/(end-start));
 }
 return curve[3]*100;
}
function challengeTitle(credits){
 const tier=challengeTiers.filter(([low])=>credits>=low).pop();
 return tier?tier[2]:'新手';
}


// 公開挑戰僅使用固定版本的分段表。沿用單段計算供舊資料回歸測試。
function dealControlRate(credits,policy){
  if(policy?.id==='public-v2')return policy.bp;
  if(policy?.id==='tier-v1')return challengeRate(credits);
  if(!policy||credits<=policy.threshold)return 0;
  // 門檻到上限之間線性增加；以萬分比計算，避免整數百分比造成明顯跳級。
  const span=policy.rampEnd-policy.threshold,progress=Math.min(span,credits-policy.threshold);
  // 先用整數比例運算，避免浮點誤差在級距邊界多跳或少跳一個萬分點。
  return Number(BigInt(progress)*BigInt(policy.lossPercent*100)/BigInt(span));
}
function chooseServerDeal({credits,mode,policy,deck,formula,roll}){
  const times=formula();
  const basisPoints=dealControlRate(credits,policy),active=basisPoints>0;
  const controlledLoss=basisPoints>0&&roll(10000)<basisPoints;
  const control={id:active?'high-score':'standard',active,...(policy?{threshold:policy.threshold,rampEnd:policy.rampEnd,lossPercent:policy.lossPercent,effectiveLossPercent:basisPoints/100}:{}),controlledLoss};
  for(let attempt=0;attempt<128;attempt++){
    const candidate=deck();
    // 檢查實際採用的帶牌結果，再將原洗牌交給引擎；不可重複套用口訣。
    const hand=(mode==='formula'?formulaDeck(candidate,times):candidate).slice(0,7);
    if(!controlledLoss||evaluate(hand).multiplier===0)return {deck:candidate,formula:times,control};
  }
  // 抽選失敗時不扣分、不提交牌局，避免悄悄放寬已決定的條件。
  throw new Error('Unable to prepare server deal');
}

// RTDB 會省略 null／空容器並重新排列物件鍵；相同投影不應因此重寫。
function sameProjection(a,b){
  const normalize=value=>{
    if(value===null||value===undefined)return null;
    if(typeof value!=='object')return value;
    const entries=Object.keys(value).sort().map(k=>[k,normalize(value[k])]).filter(([,v])=>v!==null);
    return entries.length?Object.fromEntries(entries):null;
  };
  return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
}


const MONITOR_HISTORY_LIMIT=32;
function initializeMonitor(record,now,legacy=true){
  // 只建立現有餘額基準，絕不補造開始監控以前的交易。
  return {schemaVersion:1,auditSince:now,lastAction:'baseline',
    sources:{baseline:record.game.credits,spent:0,collected:0,daily:0,transferIn:0,transferOut:0,gameNet:0,unexplained:0,legacy},
    audit:{schemaVersion:1,headRevision:record.revision,oldestRevision:record.revision,events:{}}};
}
function recordMonitorTransition(before,after,command,now){
  const previous=before.monitor||initializeMonitor(before,now,true);
  const a=before.game,b=after.game,delta=b.credits-a.credits;
  const sources={transferIn:0,transferOut:0,...previous.sources};
  if(command.action==='deal'||command.action==='advance')sources.spent-=delta;
  if(command.action==='collect')sources.collected+=delta;
  if(command.action==='daily')sources.daily+=delta;
  if(command.action==='transfer-in')sources.transferIn+=delta;
  if(command.action==='transfer-out')sources.transferOut-=delta;
  sources.gameNet=sources.collected-sources.spent;
  sources.unexplained=b.credits-(sources.baseline+sources.gameNet+sources.daily+sources.transferIn-sources.transferOut);
  const settled=command.action==='advance'&&b.phase==='SHOWDOWN';
  const latestResult=settled?{id:b.result.id,name:b.result.name,multiplier:b.result.multiplier,at:now,round:b.rounds}:previous.latestResult;
  const event={revision:after.revision,requestId:command.requestId,at:now,action:command.action,round:b.rounds,
    beforeCredits:a.credits,afterCredits:b.credits,deltaCredits:delta,beforeWin:a.win,afterWin:b.win,
    bet:b.bet,phaseBefore:a.phase,phaseAfter:b.phase,resultId:b.result?.id||'',resultName:b.result?.name||'',source:'server'};
  // 稽核與餘額在同一個帳戶 CAS 提交；重送不會再新增事件。
  const events={...(previous.audit.events||{}),['slot'+(after.revision%MONITOR_HISTORY_LIMIT)]:event};
  const audit={schemaVersion:1,headRevision:after.revision,oldestRevision:Math.min(...Object.values(events).map(e=>e.revision)),events};
  return {...previous,sources,lastAction:command.action,lastDelta:delta,audit,...(latestResult?{latestResult}:{})};
}
function monitorProjection(record,player){
  const s=record.game,m=record.monitor;
  if(!m||m.schemaVersion!==1||m.audit.headRevision!==record.revision)throw new Error('Monitoring revision mismatch');
  const identity=leaderboardEntry(player,{credits:s.credits,revision:record.revision});
  const riskFlags=[];
  if(m.sources.legacy)riskFlags.push('legacy_baseline');
  if(Math.abs(m.lastDelta||0)>=1000000)riskFlags.push('large_credit_change');
  if(m.sources.unexplained!==0)riskFlags.push('balance_mismatch');
  // 白名單投影：監控也不能取得手牌、暗牌、剩餘牌堆或登入憑證。
  const summary={schemaVersion:1,gameId:'golden-poker-7pk',name:identity.name,photoURL:identity.photoURL,
    credits:s.credits,bet:s.bet,totalBet:s.totalBet,win:s.win,phase:s.phase,rounds:s.rounds,doubles:s.doubles,
    revision:record.revision,updatedAt:record.updatedAt,lastAction:m.lastAction,source:'server',
    riskFlags,auditSince:m.auditSince,auditThroughRevision:m.audit.headRevision,sources:{...m.sources},
    ...(m.latestResult?{latestResult:{...m.latestResult}}:{}),
    ...(record.dealControl?{dealPolicy:{id:record.dealControl.id,active:record.dealControl.active,...(record.dealControl.threshold!==undefined?{threshold:record.dealControl.threshold,lossPercent:record.dealControl.lossPercent}:{})}}:{})};
  return {summary,audit:m.audit};
}
function publishMonitor(store,player,record){
  const {summary,audit}=monitorProjection(record,player);
  // 先發布稽核，再發布宣告該 revision 已有稽核的摘要；舊請求不可覆蓋新資料。
  for(const [path,value,field] of [['auditEvents',audit,'headRevision'],['monitorPlayers',summary,'revision']]){
    let done=false;
    for(let attempt=0;attempt<3;attempt++){
      const snapshot=store.read(path,player.uid),old=snapshot.value;
      if(old&&old[field]>value[field]){done=true;break;}
      if(old&&sameProjection(old,value)){done=true;break;}
      if(!snapshot.etag)throw new Error('Monitoring ETag unavailable');
      if(store.compareAndSet(path,player.uid,snapshot.etag,value)){done=true;break;}
    }
    if(!done)throw new Error('Monitoring projection conflict');
  }
}


class GameError extends Error {constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new GameError(code,message);};
const fields={load:[],deal:['bet','mode'],advance:['raise'],collect:[],double:[],guess:['choice'],daily:[]};
function validateCommand(c){
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!['game','rulesVersion','action','payload','revision','requestId'].includes(k))||c.game!=='7pk'||c.rulesVersion!==1||!Object.hasOwn(fields,c.action)||!Number.isSafeInteger(c.revision)||c.revision<0||typeof c.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(c.requestId))fail('invalid-argument','操作格式錯誤。');
  const p=c.payload;
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!(c.action==='deal'&&['challenge','rateRevision','seenBp'].includes(k))&&!fields[c.action].includes(k)))fail('invalid-argument','不接受自訂積分、牌面、時間或帳號。');
  if(c.action==='deal'&&Object.hasOwn(p,'challenge')&&p.challenge!=='tier-v1')fail('invalid-argument','不支援的挑戰版本，請重新整理。');
  if(c.action==='deal'&&(!Number.isSafeInteger(p.bet)||p.bet<1||p.bet>MAX_BET||!['random','formula'].includes(p.mode)))fail('invalid-argument','底注或模式不正確。');
  if(c.action==='deal'&&('rateRevision' in p||'seenBp' in p)&&(!Number.isSafeInteger(p.rateRevision)||p.rateRevision<0||!Number.isInteger(p.seenBp)||p.seenBp<0||p.seenBp>10000))fail('invalid-argument','請重新確認高分規則。');
  if(c.action==='advance'&&typeof p.raise!=='boolean')fail('invalid-argument','請選擇加注或繼續。');
  if(c.action==='guess'&&!['big','small'].includes(p.choice))fail('invalid-argument','請選擇大或小。');
  return c;
}
// RTDB 不保存空陣列與 null；只還原這些欄位，不替缺漏的積分補發 1,000 分。
function storedGame(s){return {...s,hand:s?.hand||[],deck:s?.deck||[],result:s?.result||null,formula:s?.formula??null,formulaRules:s?.formulaRules??null,doubleCard:s?.doubleCard??null,doubleOutcome:s?.doubleOutcome??null,lastDaily:s?.lastDaily||''};}
function safeView(record){
  const s=storedGame(record.game);
  const result=s.result?{id:s.result.id,name:s.result.name,multiplier:s.result.multiplier,indices:s.result.indices}:null;
  // 明確白名單：未開牌、牌堆、亂數密鑰及內部欄位永不傳到瀏覽器。
  return {version:1,game:'7pk',revision:record.revision,credits:s.credits,bet:s.bet,totalBet:s.totalBet,phase:s.phase,mode:s.mode,formula:s.formula,formulaRules:s.formulaRules,
    hand:s.hand.map((c,i)=>isStage(s)&&i===1?null:c),win:s.win,result,rounds:s.rounds,doubles:s.doubles,doubleCard:s.doubleCard,doubleOutcome:s.doubleOutcome,lastDaily:s.lastDaily,
    ...(record.dealTerms?{dealTerms:{bp:record.dealTerms.bp,tier:record.dealTerms.tier,revision:record.dealTerms.revision}}:{}),
    ...(record.challengeBp?{challengeBp:record.challengeBp}:{}),
    receipts:record.acks||{},updatedAt:record.updatedAt,verified:true};
}
function initializeRecord(now){
  const record={schema:1,game:freshState(),revision:0,createdAt:now,updatedAt:now,receipts:{},acks:{},order:[]};record.public=safeView(record);return record;
}
function planAction(record,command,env){
  const c=validateCommand(command),s=storedGame(record.game);
  if(record.schema!==1||!validSaved(s)||s.revision!==record.revision)fail('data-loss','雲端存檔需要檢查，原資料已保留。');
  if(c.action==='load')return {record,duplicate:true};
  // 固定順序序列化，鍵的傳送順序不影響重送判定。
  // 一般發牌的指紋保持完全相同，舊客戶端重送已完成操作時仍能取得原回執。
  const keys=c.payload.challenge?[...fields[c.action],'challenge']:[...fields[c.action]];
  if(c.action==='deal'&&'rateRevision' in c.payload)keys.push('rateRevision','seenBp');
  const fingerprint=JSON.stringify([c.action,c.revision,keys.map(k=>c.payload[k])]);
  if(Object.hasOwn(record.receipts||{},c.requestId)){
    if(record.receipts[c.requestId].fingerprint!==fingerprint)fail('request-reused','同一操作編號不可改成不同內容。');
    return {record,duplicate:true};
  }
  if(c.revision!==record.revision)fail('conflict','其他分頁已更新進度，請同步後再試。');
  if(record.lastActionAt&&env.now-record.lastActionAt<220)fail('rate-limited','操作太快，請稍候再試。');
  if(record.revision>=Number.MAX_SAFE_INTEGER-1)fail('out-of-range','操作版本已達上限。');
  const random={now:env.now};let selectedDeal;
  if(c.action==='deal'){
    selectedDeal=env.selectDeal?env.selectDeal(s,c.payload):{deck:env.deck(),formula:env.formula()};
    if(c.payload.challenge&&!selectedDeal.control?.active&&!selectedDeal.terms)fail('failed-precondition','高分挑戰尚未開放。');
    random.deck=selectedDeal.deck;random.formula=selectedDeal.formula;
  }
  if(c.action==='guess')random.card=env.card();
  let game;try{game={...reduceAction(s,c.action,c.payload,random),revision:record.revision+1};}catch(e){fail('failed-precondition',e.message);}
  if(!validSaved(game))fail('out-of-range','積分或牌局超過可處理範圍。');
  const receipts={...record.receipts},acks={...record.acks},order=[...(record.order||[])];
  receipts[c.requestId]={fingerprint,revision:game.revision};acks[c.requestId]=game.revision;order.push(c.requestId);
  // 回執和牌局一次提交；超過 16 筆的舊請求仍被 revision 阻擋。
  if(order.length>16){const old=order.shift();delete receipts[old];delete acks[old];}
  const next={...record,game,revision:game.revision,updatedAt:env.now,lastActionAt:env.now,receipts,acks,order};
  if(c.action==='deal'){
    if(selectedDeal.terms)next.dealTerms=selectedDeal.terms;else delete next.dealTerms;
    delete next.challengeBp;
    if(selectedDeal.control)next.dealControl=selectedDeal.control;else delete next.dealControl;}
  next.monitor=recordMonitorTransition(record,next,c,env.now);next.public=safeView(next);
  return {record:next,duplicate:false};
}
function applyCommand(store,uid,command,env){
  validateCommand(command);
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(uid);let record=snapshot.value;
    if(!record){if(command.action!=='load')fail('failed-precondition','請先載入帳號。');record=initializeRecord(env.now);}
    const missingMonitor=!record.monitor;
    if(missingMonitor)record={...record,monitor:initializeMonitor(record,env.now,!!snapshot.value)};
    const planned=planAction(record,command,env);
    if(snapshot.value&&planned.duplicate&&!missingMonitor){env.onRecord?.(planned.record);return safeView(planned.record);}
    if(!snapshot.etag)fail('unavailable','無法確認雲端存檔版本。');
    if(store.compareAndSet(uid,snapshot.etag,planned.record)){env.onRecord?.(planned.record);return safeView(planned.record);}
  }
  fail('conflict','同一帳號有其他操作，請同步後再試。');
}

function googleAvatar(value){
  return typeof value==='string' && value.length<=2048 && /^https:\/\/[a-z0-9.-]+\.(googleusercontent|ggpht)\.com\//i.test(value) ? value : '';
}
function leaderboardEntry(user,state){
  const name=String(user.displayName||'').trim().slice(0,40);
  return {name:name&&!name.includes('@')?name:'玩家',photoURL:googleAvatar(user.photoURL),credits:state.credits,revision:state.revision};
}
function rankLeaderboard(entries){
  let rank=0;
  return Object.entries(entries||{}).filter(([,v])=>v&&Number.isSafeInteger(v.credits)&&v.credits>=0)
    .map(([uid,v])=>({uid,...v})).sort((a,b)=>b.credits-a.credits||(a.uid<b.uid?1:a.uid>b.uid?-1:0))
    .slice(0,100).map((v,i,rows)=>{if(i===0||v.credits!==rows[i-1].credits)rank=i+1;return {...v,rank};});
}
function setupLeaderboard({document,onVisibility=()=>{}}){
  const $=id=>document.getElementById(id),dialog=$('leaderboardDialog');let uid=null,developer=false,presence=null,entriesCache=null;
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
        const name=document.createElement('span');name.textContent=String(entry.name||'玩家')+(entry.uid===uid?'（你）':'');identity.append(name);if(developer){const online=presence===null?null:Object.keys(presence[entry.uid]||{}).length>0;const indicator=document.createElement('small');indicator.className='leaderboard-presence'+(online?' is-online':'');indicator.textContent=online===null?'◌ 狀態同步中':online?'● 在線':'○ 離線';indicator.title='僅開發者可見；表示網站仍連線，斷線判定可能稍有延遲。';identity.append(indicator);}player.append(identity);
        const credits=document.createElement('td');credits.textContent=entry.credits.toLocaleString('en-US');tr.append(rank,player,credits);$('leaderboardBody').append(tr);
      }
      $('leaderboardStatus').textContent=rows.length?`前 ${rows.length} 位玩家 · 同分並列 · 雲端驗證成績`:'目前還沒有玩家紀錄。';
    }
  };
}
// 單機試玩投影：只能寫自己的 UID，並與未來可信任排行榜分開。
class TrialLeaderboardSync {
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
class VerifiedLeaderboardSync {
 constructor(api,db){this.api=api;this.db=db;this.user=null;this.stop=null;this.generation=0;}
 session(user){this.generation++;this.user=user;this.stop?.();this.stop=null;}
 watch(visible,onData=()=>{},onError=()=>{}){this.stop?.();this.stop=null;if(!visible||!this.user)return;const {api,db,generation}=this;this.stop=api.onValue(api.query(api.ref(db,'leaderboard'),api.orderByChild('credits'),api.limitToLast(100)),s=>{if(generation===this.generation)onData(s.val());},onError);}
 publish(){}
}

// Per-player CAS prevents a delayed older hand from replacing a newer score.
// Only a projection is written here; account balance remains authoritative.
function publishLeaderboard(store,user,state){
  const entry={...leaderboardEntry(user,state),verified:true};
  if(!Number.isSafeInteger(entry.credits)||entry.credits<0||!Number.isSafeInteger(entry.revision))throw new Error('Invalid ranking state');
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(user.uid),old=snapshot.value;
    if(old&&old.revision>entry.revision)return false;
    if(old&&sameProjection(old,entry))return true;
    if(!snapshot.etag)throw new Error('Ranking ETag unavailable');
    if(store.compareAndSet(user.uid,snapshot.etag,entry))return true;
  }
  throw new Error('Ranking update conflict');
}

// 每次 HTTP 獨立收集實際外連時間；編輯器診斷不啟用玩家計數。
let playerUsageEvents=null;
let playerQuotaExhausted=false;
function beginPlayerUsage(){playerUsageEvents=[];playerQuotaExhausted=false;}
function trackPlayerQuotaExhaustion(){if(playerUsageEvents!==null)playerQuotaExhausted=true;}
function trackPlayerFetch(){
  if(!playerUsageEvents)return;
  const at=Date.now(),last=playerUsageEvents[playerUsageEvents.length-1];
  if(last?.at===at)last.count++;else playerUsageEvents.push({at,count:1});
}
function usageUnavailable(){return {schemaVersion:1,status:'unavailable'};}
function safeUsageReport(value){
  // 只回傳契約欄位，Google subject 與 Library 例外內容不得流入玩家回覆。
  if(value?.schemaVersion!==1||value.status!=='ok'||value.windowMs!==86400000||value.limit!==1000||
    !Number.isSafeInteger(value.count)||value.count<0||value.count>1000||value.warning!==(value.count===1000)||
    value.isLowerBound!==value.warning||!Number.isSafeInteger(value.asOf)||value.asOf<0||
    !(value.nextExpiryAt===null||Number.isSafeInteger(value.nextExpiryAt)&&value.nextExpiryAt>value.asOf)||
    (value.count===0)!==(value.nextExpiryAt===null)||
    (value.warning?value.warningClearsAt!==value.nextExpiryAt:value.warningClearsAt!==null))return usageUnavailable();
  const {schemaVersion,status,windowMs,limit,count,isLowerBound,warning,asOf,nextExpiryAt,warningClearsAt}=value;
  return {schemaVersion,status,windowMs,limit,count,isLowerBound,warning,asOf,nextExpiryAt,warningClearsAt};
}
function finishPlayerUsage(googleSubject){
  const events=playerUsageEvents,quotaExhausted=playerQuotaExhausted;playerUsageEvents=null;playerQuotaExhausted=false;
  try{
    if(!events?.length||typeof ArcadeUsage==='undefined')return usageUnavailable();
    const subject=typeof googleSubject==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(googleSubject)?googleSubject:null;
    // 單次報告、不重試、不持有遊戲鎖；失敗不改變既有計分結果。
    const report=ArcadeUsage.recordUsage({gameId:'golden-poker-7pk',googleSubject:subject,events,quotaExhausted});
    // 未驗證身分僅累計站點總量，不能收到匿名共用的個人門檻或監控統計。
    return subject===null?usageUnavailable():safeUsageReport(report);
  }catch{return usageUnavailable();}
}

// 另一路診斷只用隔離總量；共同窗口填入 runId 後，7PK 最後加 100。
function verifyQuotaMonitorIntegrationRuntime(runId='quota-monitor-20261218-1822-v3'){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(runId))throw new Error('尚未設定監控共同診斷 runId，請勿執行。');
  const attempts=quotaFetchAttempts;
  const summary=ArcadeUsage.recordDiagnosticQuota({runId,gameId:'golden-poker-7pk',events:[{at:Date.now(),count:100}]});
  if(quotaFetchAttempts!==attempts||summary?.schemaVersion!==1||summary.status!=='ok'||summary.recordedTotal!==1000||summary.actualRemaining!==null||summary.referenceRemaining!==null||summary.completeWindow!==false||
    !['small-mary','golden-poker-5pk','golden-poker-7pk'].every((id,i)=>summary.games?.find(g=>g.gameId===id)?.recorded===[600,300,100][i]))throw new Error('共用總量診斷未通過，請停止，不要重跑。');
  const result={verified:true,quotaMonitorVersion:1,recordedDiagnosticAttempts:100,combined:1000,urlFetchCalls:0,playerDataModified:false};
  console.log(JSON.stringify(result));return result;
}

// 僅編輯器執行一次；由整合窗口填入共同 runId。只寫 Library 的診斷命名空間。
function verifyUsageIntegrationRuntime(runId='usage-integration-20261218-1750-v1'){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(runId))throw new Error('尚未設定共同診斷 runId，請勿執行。');
  const attempts=quotaFetchAttempts;
  const usage=safeUsageReport(ArcadeUsage.recordDiagnosticUsage({gameId:'golden-poker-7pk',runId,events:[{at:Date.now(),count:100}]}));
  if(quotaFetchAttempts!==attempts||usage.status!=='ok'||usage.count!==1000||!usage.warning||!usage.isLowerBound)throw new Error('共用計數診斷未通過，請停止，不要重跑。');
  const result={verified:true,usageVersion:1,recordedDiagnosticAttempts:100,combinedAtLeast:1000,urlFetchCalls:0,playerDataModified:false};
  console.log(JSON.stringify(result));return result;
}

// 熔斷只表示暫緩再試，不推測 Google 的每日額度何時重設。
const FETCH_QUOTA_KEY='URLFETCH_DAILY_BLOCK_UNTIL_V1';
const FETCH_QUOTA_PAUSE_MS=300000;
let fetchQuotaUntil=null;
let quotaFetchAttempts=0;
function quotaSignal(remainingMs){return {code:'resource-exhausted',reason:'google-urlfetch-daily',scope:'owner',retryAfterMs:Math.max(1,Math.min(FETCH_QUOTA_PAUSE_MS,remainingMs)),message:'Google 服務每日呼叫額度已用盡，請暫緩操作後再試；積分與待確認操作已保留。'};}
function quotaDetails(){return quotaSignal(fetchQuotaUntil-Date.now());}
function isDailyUrlFetchError(error){
  const message=String(error?.message||error);
  const daily=/Service invoked too many times(?: for one day)?:\s*(?:urlfetch|url fetch)(?:[.。\s]|$)/i.test(message)||/(?:單日叫用下列服務的次數過多|单日调用下列服务的次数过多|一天内调用下列服务的次数过多)[：:]\s*urlfetch(?:[.。\s]|$)/i.test(message);
  return daily&&!/short time|per second|短時間|短时间|每秒/i.test(message);
}
function assertFetchQuota(){
  if(fetchQuotaUntil===null)beginFetchRequest();
  if(fetchQuotaUntil>Date.now())throw Object.assign(new GameError('resource-exhausted',quotaDetails().message),quotaDetails());
}
function beginFetchRequest(){
  // 每次 HTTP 請求只讀一次 Properties；每個 fetch 不再重讀。
  const until=Number(PropertiesService.getScriptProperties().getProperty(FETCH_QUOTA_KEY));
  fetchQuotaUntil=Number.isSafeInteger(until)?until:0;assertFetchQuota();
}
function quotaAwareFetch(url,options){
  assertFetchQuota();
  try{quotaFetchAttempts++;trackPlayerFetch();return UrlFetchApp.fetch(url,options);}catch(error){
    // Google 的短時間節流、HTTP 429 與一般網路例外均不冒充每日額度耗盡。
    if(!isDailyUrlFetchError(error))throw error;
    trackPlayerQuotaExhaustion();
    fetchQuotaUntil=Date.now()+FETCH_QUOTA_PAUSE_MS;
    try{PropertiesService.getScriptProperties().setProperty(FETCH_QUOTA_KEY,String(fetchQuotaUntil));}catch{/* 本次請求仍停止後續 fetch；儲存失敗不改動帳務。 */}
    throw Object.assign(new GameError('resource-exhausted',quotaDetails().message),quotaDetails());
  }
}

// 僅快取可重建投影；不得用這個 store 存放帳戶、私牌、登入或扣款回執。
function projectionStore(path){
  if(!['/leaderboard','/monitorPlayers','/auditEvents'].includes(path))throw new Error('Projection path not allowed');
  let cache;try{cache=typeof CacheService==='undefined'?null:CacheService.getScriptCache();}catch{}
  const forceRead=new Set(),key=id=>'7pk-projection-v1:'+path+'/'+id;
  const drop=id=>{try{cache?.remove(key(id));}catch{}};
  const remember=(id,snapshot)=>{try{
    if(typeof snapshot.etag!=='string'||!snapshot.etag)return;
    const text=JSON.stringify({value:snapshot.value,etag:snapshot.etag,expiresAt:Date.now()+60000});
    // UTF-16 每字元最多 3 UTF-8 bytes，保守限長避免超過 Cache 100 KB。
    if(text.length<=30000)cache?.put(key(id),text,60);
  }catch{/* 快取提前失效／不可用時回退 GET，不影響 CAS。 */}};
  return {
    read:id=>{
      if(!forceRead.delete(id))try{
        const saved=JSON.parse(cache?.get(key(id))||'null');
        if(saved&&typeof saved.etag==='string'&&saved.etag&&saved.expiresAt>Date.now()&&saved.expiresAt<=Date.now()+60000&&Object.hasOwn(saved,'value')&&(saved.value===null||typeof saved.value==='object'&&!Array.isArray(saved.value)))return saved;
      }catch{}
      const snapshot=databaseRequest(path+'/'+id);remember(id,snapshot);return snapshot;
    },
    compareAndSet:(id,etag,value)=>{
      if(!etag)throw new Error('Projection ETag unavailable');
      try{
        const result=databaseRequest(path+'/'+id,'put',value,etag);drop(id);
        if(result.conflict){forceRead.add(id);return false;}
        remember(id,{value,etag:result.etag});return true;
      }catch(error){drop(id);forceRead.add(id);throw error;}
    }
  };
}

// 擁有者可於編輯器執行的純記憶體驗收；不讀寫 Properties/Cache/RTDB，無 UrlFetch。
function verifyQuotaRuntime(){
  const bytes=Utilities.computeHmacSha256Signature('7pk-quota-smoke','synthetic-only');
  const hex=bytes.map(b=>((b+256)%256).toString(16).padStart(2,'0')).join('');
  if(hex!=='fb6d025b21df7e41f276ed2f3d1fa97ab7dbe67b77901d10d0dccfabc42b6b5a')throw new Error('HMAC runtime mismatch');
  if(!sameProjection({b:2,a:1,empty:[]},{a:1,b:2})||sameProjection({credits:500},{credits:501}))throw new Error('Projection comparison mismatch');
  for(const message of ['Service invoked too many times: urlfetch.','單日叫用下列服務的次數過多：urlfetch。','单日调用下列服务的次数过多：urlfetch。'])if(!isDailyUrlFetchError(new Error(message)))throw new Error('Daily quota policy mismatch');
  for(const message of ['Service invoked too many times in a short time: urlfetch.','短時間內叫用下列服務的次數過多：urlfetch。','單日叫用下列服務的次數過多：properties。'])if(isDailyUrlFetchError(new Error(message)))throw new Error('False daily quota signal');
  const quota=quotaSignal(300000);if(quota.code!=='resource-exhausted'||quota.reason!=='google-urlfetch-daily'||quota.scope!=='owner'||quota.retryAfterMs!==300000)throw new Error('Quota contract mismatch');
  const now=Date.now(),record=initializeRecord(now);record.monitor=initializeMonitor(record,now,false);
  const command={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'random'},revision:0,requestId:Utilities.getUuid()};
  const next=planAction(record,command,{now,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1}).record;
  const view=safeView(next),projection=monitorProjection(next,{uid:'synthetic-only',displayName:'Synthetic'});
  if(view.credits!==490||view.hand[1]!==null||view.deck!==undefined||projection.audit.headRevision!==1||projection.summary.sources.unexplained!==0)throw new Error('Synthetic state mismatch');
  if(!planAction(next,command,{now}).duplicate||next.game.credits!==490)throw new Error('Replay safety mismatch');
  const result={verified:true,externalCalls:0,propertiesCalls:0,playerDataModified:false,hmac:true,projectionEquality:true,typedQuota:true,replay:true};
  console.log(JSON.stringify(result));return result;
}

// 僅在協調的部署窗口由擁有者執行一次；最多 4 次外連，不碰任何玩家路徑。
function verifyQuotaCASRuntime(){
  const started=quotaFetchAttempts,path='/backendChecks/quota-'+Utilities.getUuid();
  try{
    beginFetchRequest();
    const before=databaseRequest(path);
    if(!before.etag||before.value!==null)throw new Error('Isolated check path unavailable');
    const marker={kind:'quota-cas-check',state:'committed',createdAt:Date.now()};
    const written=databaseRequest(path,'put',marker,before.etag);
    if(written.conflict||!written.etag)throw new Error('Conditional PUT failed');
    const stale=databaseRequest(path,'put',{kind:'quota-cas-check',state:'stale'},before.etag);
    if(!stale.conflict)throw new Error('Stale ETag was not rejected');
    const after=databaseRequest(path);
    if(after.etag!==written.etag||!sameProjection(after.value,marker))throw new Error('Stored marker changed');
    const result={verified:true,urlFetchAttempts:quotaFetchAttempts-started,isolated:true,playerDataModified:false};
    if(result.urlFetchAttempts!==4)throw new Error('Unexpected fetch budget');
    console.log(JSON.stringify(result));return result;
  }catch(error){console.log(JSON.stringify({verified:false,urlFetchAttempts:quotaFetchAttempts-started,code:error.code||'runtime-check-failed',reason:error.reason||null}));throw error;}
}


// 只在達門檻開新局時讀一次屬性。公開副本走原有 serviceStatus 訂閱。
function readRateConfig(){
 const raw=PropertiesService.getScriptProperties().getProperty('PUBLIC_DEAL_RATES_V2');
 if(raw==null)return defaultRates;
 let config;try{config=JSON.parse(raw);}catch{}
 if(!validRates(config))throw new GameError('unavailable','分級規則暫時無法讀取，沒有扣分。');
 return config;
}
function publicRatesOf(config){
 const {revision,challenge}=config;
 return {revision,challenge};
}
// 舊 UI 沒有規則列，用既有錯誤訊息提示。僅限同帳號、同一局、同押分、同發牌方式的下一次明確操作。
// 快取提前失效只會重新提示，沒有任何帳目或牌面保存在快取。
function legacyRateNotice(context,payload,revision,bp){
 const message='高手模式 · 強制未中獎 '+bp/100+'%，未扣分。確認請再按發牌。';
 if(!context)throw new GameError('failed-precondition',message);
 const key=['7pk-notice',context.uid,context.revision,revision,bp,payload.mode,payload.bet,payload.challenge||''].join(':');
 let confirmed=false;
 try{
  const cache=CacheService.getScriptCache(),first=cache.get(key);
  if(first&&first!==context.requestId)confirmed=true;
  else if(!first)cache.put(key,context.requestId,90);
 }catch{throw new GameError('failed-precondition','請重新整理以查看高手模式規則，未扣分。');}
 if(!confirmed)throw new GameError('failed-precondition',message);
}
function challengePolicy(credits,payload,config,context){
 if(credits<challengeTiers[0][0]){
  if(payload.challenge)throw new GameError('failed-precondition','未滿 1,000 萬分，請直接發牌。');
  return null;
 }
 const rules=config||readRateConfig(),bp=challengeRate(credits,rules.challenge);
 if(payload.seenBp===undefined&&payload.rateRevision===undefined){
  legacyRateNotice(context,payload,rules.revision,bp);
 }else if(payload.rateRevision!==rules.revision||payload.seenBp!==bp){
  throw new GameError('failed-precondition','高手模式比例已更新，未扣分。請確認新比例後再發牌。');
 }
 return {id:'public-v2',bp,revision:rules.revision,threshold:10000000,rampEnd:2000000000,lossPercent:rules.challenge[3]};
}
function validateRateAdmin(c){
 const bad=()=>{throw new GameError('invalid-argument','請確認規則版本與百分比。');};
 if(c.game!=='7pk'||!['setRates','syncRates'].includes(c.action)||typeof c.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(c.requestId))bad();
 const saving=c.action==='setRates';
 const keys=saving?['game','requestId','action','revision','challenge']:['game','requestId','action'];
 if(Object.keys(c).some(k=>!keys.includes(k))||(saving&&(!validRates(c)||c.revision>=Number.MAX_SAFE_INTEGER)))bad();
 return c;
}
function manageRates(c,developer){
 if(!developer)throw new GameError('permission-denied','僅限已驗證的 7PK 開發者。');
 let config;
 // 樂觀版本檢查與去重在同一個短鎖完成；任何網路操作都在釋放鎖後。
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1500))throw new GameError('unavailable','其他設定正在儲存，請稍後重試。');
 try{
  config=readRateConfig();
  if(c.action==='setRates'){
   if(config.requestId===c.requestId){
    if(config.revision!==c.revision+1||JSON.stringify(c.challenge)!==JSON.stringify(config.challenge))
     throw new GameError('request-reused','這筆變更已經處理，請重新同步。');
   }else{
    if(config.revision!==c.revision)throw new GameError('conflict','設定已變更，請先同步最新設定。');
    config={...publicRatesOf(c),revision:c.revision+1,requestId:c.requestId,updatedAt:Date.now()};
    PropertiesService.getScriptProperties().setProperty('PUBLIC_DEAL_RATES_V2',JSON.stringify(config));
   }
  }
 }finally{lock.releaseLock();}
 // 只寫既有狀態下的獨立節點，不碰玩家資料或遊戲開關。舊請求不得覆蓋較新版本。
 const path='/serviceStatus/dealRates',data=publicRatesOf(config);
 for(let attempt=0;attempt<3;attempt++){
  const snap=databaseRequest(path);
  if(snap.value?.revision>data.revision)throw new GameError('conflict','有更新的規則，請重新同步。');
  if(snap.value&&JSON.stringify(publicRatesOf(snap.value))===JSON.stringify(data))return data;
  if(!snap.etag)break;
  if(!databaseRequest(path,'put',data,snap.etag).conflict)return data;
 }
 throw new GameError('unavailable','請按同步設定確認公開版本。');
}

const DATABASE_URL='https://golden-7pk-vincenttuan-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_API_KEY='AIzaSyDejJwGUXBzBfBXppNJFIMI1yGv_LrYvlk';
const PROJECT_ID='golden-7pk-vincenttuan';
let drawSecret;
function jsonResponse(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function databaseRequest(path,method='get',value,etag){
  const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
  // RTDB PATCH 不支援要求 ETag；帳戶與投影仍使用 GET/PUT 的 CAS。
  if(method!=='patch')headers['X-Firebase-ETag']='true';
  if(etag!==undefined)headers['if-match']=etag;
  const response=quotaAwareFetch(DATABASE_URL+path+'.json',{method,headers,contentType:'application/json',muteHttpExceptions:true,...(value===undefined?{}:{payload:JSON.stringify(value)})});
  const code=response.getResponseCode();
  if(code===412)return {conflict:true};
  if(code!==200)throw new GameError('unavailable','雲端暫時忙碌，請重試同一操作。');
  const h=response.getAllHeaders(),key=Object.keys(h).find(k=>k.toLowerCase()==='etag');
  return {value:JSON.parse(response.getContentText()),etag:key?h[key]:undefined};
}
function precheckPlayerToken(idToken){
  // 未驗證 claims 只用來提前拒絕，絕不據此授權或略過 Google 查核。
  if(typeof idToken!=='string'||idToken.length>10000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken))throw new GameError('unauthenticated','請重新登入 Google。');
  let claims;try{claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(idToken.split('.')[1])).getDataAsString());}catch{throw new GameError('unauthenticated','登入格式不正確。');}
  if(!claims||typeof claims!=='object'||Array.isArray(claims)||claims.aud!==PROJECT_ID||claims.iss!=='https://securetoken.google.com/'+PROJECT_ID||typeof claims.sub!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(claims.sub)||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||!Number.isFinite(claims.auth_time)||claims.auth_time<0||!Number.isFinite(claims.iat)||claims.iat>Date.now()/1000+60||claims.firebase?.sign_in_provider!=='google.com')throw new GameError('unauthenticated','登入來源不正確或已過期。');
  return claims;
}
function verifyPlayer(idToken){
  const claims=precheckPlayerToken(idToken);
  const response=quotaAwareFetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+FIREBASE_API_KEY,{method:'post',contentType:'application/json',payload:JSON.stringify({idToken}),muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw new GameError('unauthenticated','Google 登入已失效，請重新登入。');
  const user=JSON.parse(response.getContentText()).users?.[0];
  if(!user||user.disabled||!user.emailVerified||!user.providerUserInfo?.some(p=>p.providerId==='google.com')||!/^[A-Za-z0-9_-]{1,128}$/.test(user.localId))throw new GameError('unauthenticated','請使用已驗證的 Google 帳號。');
  if(claims.aud!==PROJECT_ID||claims.iss!=='https://securetoken.google.com/'+PROJECT_ID||claims.sub!==user.localId||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||!Number.isFinite(claims.auth_time)||claims.auth_time<Number(user.validSince||0)||claims.iat>Date.now()/1000+60||claims.firebase?.sign_in_provider!=='google.com')throw new GameError('unauthenticated','登入來源不正確。');
  const developer=user.email==='vincenttuan@gmail.com'&&user.providerUserInfo.some(p=>p.providerId==='google.com'&&p.email===user.email);
  return {developer,uid:user.localId,displayName:user.displayName,photoURL:user.photoUrl,googleSubject:user.providerUserInfo.find(p=>p.providerId==='google.com')?.rawId};
}
function serverRandom(max){
  const secret=drawSecret||(drawSecret=PropertiesService.getScriptProperties().getProperty('DRAW_SECRET'));
  if(!secret)throw new GameError('unavailable','後端尚未初始化。');
  const limit=Math.floor(4294967296/max)*max;let value;
  do{const bytes=Utilities.computeHmacSha256Signature(Utilities.getUuid()+':'+Utilities.getUuid(),secret);value=bytes.slice(0,4).reduce((n,b)=>n*256+((b+256)%256),0);}while(value>=limit);
  return value%max;
}
function serverDeck(){const d=Array.from({length:54},(_,i)=>i);for(let i=53;i>0;i--){const j=serverRandom(i+1);[d[i],d[j]]=[d[j],d[i]];}return d;}
function publicDealTerms(credits,policy){
 return {bp:policy.bp,revision:policy.revision,tier:challengeTiers.filter(([low])=>credits>=low).length};
}
function publicDeal(s,p,uid,command){
 const policy=challengePolicy(s.credits,p,null,{uid,revision:s.revision,requestId:command.requestId});
 const selected=chooseServerDeal({credits:s.credits,mode:p.mode,policy,deck:serverDeck,formula:()=>serverRandom(2)+1,roll:max=>serverRandom(max)});
 if(policy)selected.terms=publicDealTerms(s.credits,policy);
 return selected;
}
function doPost(event){
  let response,googleSubject;beginPlayerUsage();
  try{
    const body=event?.postData?.contents||'';
    if(body.length>12000)throw new GameError('invalid-argument','請求過大。');
    let payload;try{payload=JSON.parse(body);}catch{throw new GameError('invalid-argument','請求格式錯誤。');}
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(k=>!['idToken','command'].includes(k)))throw new GameError('invalid-argument','請求格式錯誤。');
    const admin=['setRates','syncRates'].includes(payload.command?.action);
    const command=admin?validateRateAdmin(payload.command):validateCommand(payload.command);
    if(PropertiesService.getScriptProperties().getProperty('GAME_ENABLED')!=='true')throw new GameError('maintenance','安全升級中，請稍後再試。');
    beginFetchRequest();
    const verified=verifyPlayer(payload.idToken),{googleSubject:subject,developer,...player}=verified,uid=player.uid;googleSubject=subject;
    if(admin){
      const data=manageRates(command,developer);
      response={ok:true,requestId:command.requestId,data};
    }else{
    const store={read:id=>databaseRequest('/accounts/'+id),
      compareAndSet:(id,etag,value)=>{if(!etag)throw new GameError('unavailable','無法確認存檔版本。');return !databaseRequest('/accounts/'+id,'put',value,etag).conflict;}};
    let selectedDeal,card,committedRecord;
    const env={now:Date.now(),onRecord:record=>{committedRecord=record;},selectDeal:(s,p)=>selectedDeal||(selectedDeal=publicDeal(s,p,uid,command)),card:()=>card??(card=serverRandom(52))};
    const state=applyCommand(store,uid,command,env);
    // The private account commits first, so realtime game acknowledgement does
    // not wait for the ranking projection. A projection failure never rolls back a hand.
    try{publishLeaderboard(projectionStore('/leaderboard'),player,state);}catch(e){console.warn('Ranking projection deferred; next action repairs it.');}
    try{publishMonitor(monitorStore(),player,committedRecord);}catch(e){console.warn('Monitoring projection deferred; canonical account audit retained.');}
    response={ok:true,requestId:command.requestId,state,...(fetchQuotaUntil>Date.now()?{quota:quotaDetails()}:{})};
    }
  }catch(error){response={ok:false,error:{code:error instanceof GameError?error.code:'unavailable',message:error instanceof GameError?error.message:'連線暫時異常，請重試原操作。',...(error.reason==='google-urlfetch-daily'?{reason:error.reason,scope:error.scope,retryAfterMs:error.retryAfterMs}:{})}};}
  finally{const usage=finishPlayerUsage(googleSubject);if(response)response.usage=usage;}
  return jsonResponse(response);
}
function doGet(){return jsonResponse({service:'golden-7pk-secure-game',version:2,monitorSchemaVersion:1,quotaVersion:1,usageVersion:1,quotaMonitorVersion:1,backendRevision:11,challengeVersion:2});}
function monitorStore(){const stores={auditEvents:projectionStore('/auditEvents'),monitorPlayers:projectionStore('/monitorPlayers')};return {read:(path,uid)=>stores[path].read(uid),compareAndSet:(path,uid,etag,value)=>stores[path].compareAndSet(uid,etag,value)};}
function initializeMonitoring(){
  // 僅由專案擁有者在 Apps Script 編輯器執行；不開放 HTTP 管理命令。
  const accounts=databaseRequest('/accounts').value||{},ranking=databaseRequest('/leaderboard').value||{};
  let initialized=0;
  for(const uid of Object.keys(accounts)){
    let record;
    for(let attempt=0;attempt<3;attempt++){
      const snapshot=databaseRequest('/accounts/'+uid);record=snapshot.value;
      if(!record)break;
      if(record.monitor)break;
      if(!validSaved(storedGame(record.game)))throw new Error('Invalid account; initialization stopped');
      const next={...record,monitor:initializeMonitor(record,Date.now(),true)};
      if(!databaseRequest('/accounts/'+uid,'put',next,snapshot.etag).conflict){record=next;break;}
      record=null;
    }
    if(!record?.monitor)throw new Error('Concurrent account update; retry initialization');
    const identity=ranking[uid]||{};
    publishMonitor(monitorStore(),{uid,displayName:identity.name||'玩家',photoURL:identity.photoURL},record);initialized++;
  }
  const status=databaseRequest('/serviceStatus').value||{};
  databaseRequest('/serviceStatus','patch',{monitorEnabled:true,monitorSchemaVersion:1,monitorCapabilities:{grants:false,moderation:false,transfers:false},monitorHistoryLimit:32});
  console.log(JSON.stringify({monitorEnabled:true,initialized,historyLimit:32,gameEnabled:status.gameEnabled}));
}
function verifyMonitoringRuntime(){
  const policy=challengePolicy(2000000000,{challenge:'tier-v1',rateRevision:0,seenBp:8000},defaultRates);
  let record=initializeRecord(Date.now());record.game.credits=policy.rampEnd;
  record.monitor=initializeMonitor(record,Date.now(),false);
  const command={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'formula',challenge:'tier-v1'},revision:0,requestId:Utilities.getUuid()};
  let now=Date.now();
  record=planAction(record,command,{now,selectDeal:s=>({...chooseServerDeal({credits:s.credits,mode:'formula',policy,deck:serverDeck,formula:()=>2,roll:()=>0}),terms:publicDealTerms(s.credits,policy)})}).record;
  for(let i=0;i<3;i++)record=planAction(record,{...command,action:'advance',payload:{raise:false},revision:record.revision,requestId:Utilities.getUuid()},{now:now+=1000}).record;
  const projection=monitorProjection(record,{uid:'runtime-only',displayName:'Runtime'}),view=safeView(record);
  if(view.dealTerms?.bp!==8000||record.game.win!==0||projection.audit.headRevision!==4||projection.summary.sources.unexplained!==0||view.dealControl!==undefined||view.monitor!==undefined)throw new Error('Monitoring runtime check failed');
  console.log(JSON.stringify({verified:true,monitorAudit:true,privateDealControl:true,formulaPreserved:record.game.hand[4]===formulaTarget(record.game.hand[0],2),playerDataModified:false}));
}
function verifyChallengeRuntime(){
  // 只使用合成牌局，不讀玩家帳戶、不呼叫 UrlFetch。
  if(challengePolicy(20000000,{rateRevision:0,seenBp:1250},defaultRates).bp!==1250)throw new Error('Unified policy mismatch');
  if(challengeRate(30000000,[20,40,60,80])!==3000)throw new Error('Custom settings mismatch');
  const checks=[[9999999,0],[10000000,1000],[30000000,1500],[50000000,2000],[125000000,3500],[200000000,5000],[1100000000,6500],[2000000000,8000],[Number.MAX_SAFE_INTEGER,8000]];
  for(const [credits,rate] of checks)if(challengeRate(credits)!==rate)throw new Error('Challenge curve mismatch');
  verifyMonitoringRuntime();
  console.log(JSON.stringify({verified:true,challengeVersion:2,checks:checks.length,unified:true,customCurves:true,playerDataModified:false}));
}
function setupBackend(){
  const p=PropertiesService.getScriptProperties();
  if(!p.getProperty('DRAW_SECRET'))p.setProperty('DRAW_SECRET',Utilities.getUuid()+Utilities.getUuid());
  databaseRequest('/serviceStatus');console.log('後端初始化完成。');
}
function verifyTransferAccountingRuntime(){
  // 純合成帳戶驗證；不讀寫任何玩家帳戶，也不建立獎勵或轉帳請求。
  const now=Date.now(),base=initializeRecord(now);
  base.monitor=initializeMonitor(base,now,false);
  const credited={...base,game:{...base.game,credits:600,revision:1},revision:1,updatedAt:now,
    arcadeTransfers:{incoming:{'synthetic-receipt':{amount:100}}}};
  credited.monitor=recordMonitorTransition(base,credited,{action:'transfer-in',requestId:'synthetic-in'},now);
  const debited={...credited,game:{...credited.game,credits:550,revision:2},revision:2};
  debited.monitor=recordMonitorTransition(credited,debited,{action:'transfer-out',requestId:'synthetic-out'},now);
  const next=planAction(debited,{game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'random'},revision:2,requestId:Utilities.getUuid()},
    {now:now+1000,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1}).record;
  const summary=monitorProjection(next,{uid:'runtime-only',displayName:'Runtime'}).summary;
  if(next.game.credits!==540||summary.sources.transferIn!==100||summary.sources.transferOut!==50||summary.sources.unexplained!==0||
    next.arcadeTransfers.incoming['synthetic-receipt'].amount!==100||safeView(next).arcadeTransfers!==undefined)
    throw new Error('Transfer accounting runtime failed');
  console.log(JSON.stringify({verified:true,arcadeWalletVersion:1,transferAccounting:true,permanentReceiptPreserved:true,playerDataModified:false}));
}
function enableArcadeWalletCompatibility(){
  verifyTransferAccountingRuntime();
  // 僅擁有者於新部署完成後執行：標記相容性，不開啟前端轉帳入口。
  databaseRequest('/serviceStatus','patch',{arcadeWalletVersion:1});
  console.log('Arcade wallet compatibility ready');
}
function enableBackend(){
  // Editor execution returns a /dev URL from getService().getUrl(). Only use
  // the explicitly configured, published /exec endpoint.
  const apiUrl=databaseRequest('/serviceStatus').value?.apiUrl;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(apiUrl||''))throw new Error('請先設定正式 /exec 後端網址。');
  setupBackend();PropertiesService.getScriptProperties().setProperty('GAME_ENABLED','true');
  databaseRequest('/serviceStatus','patch',{gameEnabled:true,version:1,apiUrl});
  console.log('安全遊戲已啟用。');
}
function verifyBackendRuntime(){
 setupBackend();
 const path='/backendChecks/'+Utilities.getUuid(),now=Date.now(),snapshot=databaseRequest(path),record=initializeRecord(now);
 const command={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'formula'},revision:0,requestId:Utilities.getUuid()};
 const next=planAction(record,command,{now,deck:serverDeck,formula:()=>1}).record;
 if(!snapshot.etag||databaseRequest(path,'put',next,snapshot.etag).conflict)throw new Error('Initial CAS failed');
 if(!databaseRequest(path,'put',record,snapshot.etag).conflict)throw new Error('Stale CAS accepted');
 const stored=databaseRequest(path).value,view=safeView(stored);
 if(stored.game.credits!==490||view.deck!==undefined||view.hand[1]!==null||!planAction(stored,command,{now}).duplicate)throw new Error('Safe state failed');
 let round=stored;
 for(let i=0;i<3;i++)round=planAction(round,{...command,action:'advance',payload:{raise:false},revision:round.revision,requestId:Utilities.getUuid()},{now:now+(i+1)*1000}).record;
 if(round.game.hand.length!==7||round.game.hand[4]!==formulaTarget(round.game.hand[0],1))throw new Error('Formula failed');
 const daily=planAction(record,{...command,action:'daily',payload:{}},{now}).record;
 if(daily.game.credits!==650)throw new Error('Daily failed');
 console.log(JSON.stringify({verified:true,initial:500,daily:150,hiddenCard:true,hiddenDeck:true,staleWriteRejected:true,duplicateSafe:true,formula:true}));
}
