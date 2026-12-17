// 金撲克 7PK：純函式狀態機；同一套動作可移至可信任伺服器執行。
export const PAYTABLE=[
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
export const MAX_BET=1000000,MAX_CREDITS=Number.MAX_SAFE_INTEGER-64000000200;
export const STAGES=['STAGE_1','STAGE_2','STAGE_3'];
export const isStage=s=>STAGES.includes(s.phase);
const cardOK=c=>Number.isInteger(c)&&c>=0&&c<54;
export function compare(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d;}return 0;}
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
export function evaluateFive(hand){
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
export function evaluate(hand){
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
export function evaluateVisible(hand){
 const cards=hand.filter(c=>c!==null);if(cards.length===5)return evaluateFive(cards);
 const counts=new Map();for(const c of cards.filter(c=>c<52)){const r=c%13+2;counts.set(r,(counts.get(r)||0)+1);}
 const wild=cards.filter(c=>c>=52).length,groups=[...counts.values()].sort((a,b)=>b-a);
 let id=null;
 if(cards.length>=4&&(groups[0]||0)+wild>=4)id='four';
 else if(cards.length>=3&&(groups[0]||0)+wild>=3)id=counts.get(3)===3?'threeThrees':'three';
 else if(cards.length>=4&&((groups[0]===2&&groups[1]===2)||(groups[0]===2&&wild>=1)||wild>=2))id='twoPair';
 return PAYTABLE.find(p=>p.id===id)||null;
}
export function randomInt(n){const a=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;do{crypto.getRandomValues(a);}while(a[0]>=limit);return a[0]%n;}
export function shuffledDeck(){const deck=Array.from({length:54},(_,i)=>i);for(let i=53;i>0;i--){const j=randomInt(i+1);[deck[i],deck[j]]=[deck[j],deck[i]];}return deck;}
export function formulaTarget(card,times){
 // A=1、J=11、Q=12、K=13；0 餘數視為 K。鬼牌先映射 A／K。
 let rank=card<52?(card%13===12?1:card%13+2):(card===52?1:13),suit=card<52?Math.floor(card/13):0;
 const nextSuit=[1,3,0,2]; // 黑桃 → 紅心 → 方塊 → 梅花 → 黑桃
 for(let i=0;i<times;i++){rank=(rank*2)%13||13;suit=nextSuit[suit];}
 return suit*13+(rank===1?12:rank-2);
}
export function formulaDeck(deck,times){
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
export function freshState(){return {version:1,game:'7pk',revision:0,credits:1000,bet:10,totalBet:0,phase:'BET_INIT',mode:'formula',formula:null,hand:[],deck:[],win:0,result:null,rounds:0,doubles:0,doubleCard:null,doubleOutcome:null,lastDaily:''};}
export const taiwanDate=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
export function validSaved(s){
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
export function reduceAction(s,action,payload={},random={}){
 if(!validSaved(s))throw new Error('存檔格式異常，請使用重設試玩。');
 if(action==='reset')return freshState();
 if(action==='daily'){
   if(!(s.phase==='BET_INIT'||(s.phase==='SHOWDOWN'&&s.win===0)))throw new Error('請先完成本局。');
   const today=taiwanDate(random.now);if(s.lastDaily===today)throw new Error('今天已經領過。');
   if(s.credits>MAX_CREDITS-200)throw new Error('積分已達上限。');
   return {...s,credits:s.credits+200,lastDaily:today};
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
   if(s.credits+s.win>MAX_CREDITS)throw new Error('積分已達上限，請重設試玩。');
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
export function publicState(s){const {deck,...view}=s;return {...structuredClone(view),hand:s.hand.map((c,i)=>isStage(s)&&i===1?null:c)};}
