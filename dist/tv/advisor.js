import {evaluate,evaluateFive,compare,formulaTarget} from '../engine.js';
const rank=c=>c%13+2;
export function advisorCard(c){return c>=52?(c===52?'紅鬼':'黑鬼'):`${['♠','♥','♣','♦'][Math.floor(c/13)]}${({11:'J',12:'Q',13:'K',14:'A'}[rank(c)]||rank(c))}`;}
// 分析入口只複製畫面可見欄位；即使誤傳完整存檔，也不讀暗牌、牌堆或內部帶法。
export function advisorSnapshot(v){
 const stage=/^STAGE_[123]$/.test(v.phase),hand=Array.from({length:v.hand?.length||0},(_,i)=>stage&&i===1?null:v.hand[i]);
 return {hand,phase:v.phase,mode:v.mode,bet:v.bet,totalBet:v.totalBet,credits:v.credits,win:v.win,doubles:v.doubles,rounds:v.rounds,formulaRules:v.formulaRules,doubleCard:v.doubleCard,doubleOutcome:v.doubleOutcome};
}
function bestVisible(cards){
 if(cards.length<5)return null;if(cards.length===7)return evaluate(cards);let best=null,bestNatural=0;
 function visit(start,picked){if(picked.length===5){const next=evaluateFive(picked),natural=picked.filter(c=>c<52).length,order=best?compare(next.vector,best.vector):1;if(order>0||order===0&&natural>bestNatural){best=next;bestNatural=natural;}return;}
  for(let i=start;i<cards.length;i++)visit(i+1,[...picked,cards[i]]);
 }visit(0,[]);return best;
}
const odds=(n,total)=>`${n}／${total}（約 ${(100*n/total).toFixed(1)}%）`;
export function analyzeVisible(input){
 const v=advisorSnapshot(input),cards=v.hand.filter(Number.isInteger),natural=cards.filter(c=>c<52),jokers=cards.length-natural.length;
 const counts=new Map();for(const c of natural)counts.set(rank(c),(counts.get(rank(c))||0)+1);
 const pairs=[...counts].filter(([,n])=>n>=2),best=bestVisible(cards),stage=/^STAGE_[123]$/.test(v.phase);
 const mode=v.mode==='formula'?'傳統帶牌':'隨機發牌',position=v.hand.map((c,i)=>`第 ${i+1} 格 ${c===null?'暗牌':advisorCard(c)}`).join(' · ');
 const result={title:`${mode} · ${stage?`第 ${v.phase.at(-1)} 次決策`:v.win>0?'收分／比倍':v.hand.length?'本局結果':'開始前'}`,position:position||'尚未發牌',summary:'',prediction:[],suggestion:'',basis:'僅分析已翻開的牌；候選與機會不代表保證中獎。'};
 if(!cards.length){result.summary=`目前積分 ${v.credits.toLocaleString()}，底注 ${v.bet.toLocaleString()}。`;
  result.prediction=[v.mode==='formula'?'發出第 1、3 格後，可列出第 5、7 格的一帶／二帶候選。':'發牌前每張牌都未知，不能預測哪張牌先出現。'];
  result.suggestion=v.credits<v.bet?'積分不足目前底注，請先調低底注。':`以目前底注完成一局最多投入 ${(v.bet*4).toLocaleString()} 分；保守玩法可先用小底注，發牌後再看明牌。`;return result;
 }
 result.summary=`已知 ${cards.length} 張${stage?'，第 2 格仍蓋著':''}。${best?`明牌最佳五張：${best.name}。`:pairs.length?`明牌已有 ${pairs.map(([r,n])=>`${({11:'J',12:'Q',13:'K',14:'A'}[r]||r)} 的 ${n} 張同點數`).join('、')}。`:'明牌尚未形成自然對子。'}${jokers?`其中 ${jokers} 張鬼牌可百搭。`:''}`;
 if(!stage){
  if(v.win>0){
   result.summary+=`目前可收 ${v.win.toLocaleString()} 分，已完成 ${v.doubles}／5 關比倍。`;
   result.prediction=v.doubles>=5?['已達比倍上限，這局只能收分。']:['下一次比倍獨立抽 52 張普通牌：大 24／52、小 24／52、7 平手 4／52。','排除平手後，大與小各 50%；上一張開大或開小，不會讓下一張更容易反向。'];
   if(v.doubleCard!==null&&Number.isInteger(v.doubleCard))result.prediction.unshift(`上一張比倍：${advisorCard(v.doubleCard)}，${v.doubleOutcome==='tie'?'平手，獎分保留':v.doubleOutcome==='win'?'猜中':'未中'}。`);
   result.suggestion=v.doubles>=5?'已完成 5 關，請按中間「收分」。':`偏保守建議：收下 ${v.win.toLocaleString()} 分。若選比倍，猜錯會失去這筆待收獎分；沒有哪一邊比較容易中。`;
  }else{result.prediction=[v.doubleOutcome==='lose'?'這次比倍未中，不代表下一次比較容易猜中。':'此局已結束，下一局重新發牌。'];result.suggestion='下一局可重新調整底注；不必為了追回上一局而提高押分。';}
  return result;
 }
 let formulaStrong=false;
 if(v.mode==='formula'){
  const exact=v.formulaRules===2;
  let steps=[1,2];if(exact&&Number.isInteger(v.hand[0])&&Number.isInteger(v.hand[4]))steps=steps.filter(n=>formulaTarget(v.hand[0],n)===v.hand[4]);
  if(!steps.length){result.prediction.push('第 1、5 格不符合這版公式，暫停公式推測，請重新確認牌局。');}
  else{
   result.prediction.push(steps.length===1?`由已翻開的第 1、5 格可推得本局為「${steps[0]===1?'一帶':'二帶'}」。`:'帶法尚未由明牌確認，先保留一帶、二帶兩種候選，不把其中一種當成答案。');
   for(const [source,target] of [[0,4],[2,6]])if(Number.isInteger(v.hand[source])){
    result.prediction.push(`第 ${source+1} 格 ${advisorCard(v.hand[source])} → 第 ${target+1} 格${Number.isInteger(v.hand[target])?'已開 '+advisorCard(v.hand[target])+'；公式對照':'候選'}：${steps.map(n=>`${n===1?'一帶':'二帶'} ${advisorCard(formulaTarget(v.hand[source],n))}`).join('／')}。`);
   }
   if(Number.isInteger(v.hand[5])&&steps.length===1){const candidates=Array.from({length:54},(_,c)=>c).filter(c=>!cards.includes(c)&&formulaTarget(c,steps[0])===v.hand[5]);result.prediction.push(`由第 6 格 ${advisorCard(v.hand[5])} 逆推，第 2 格候選為 ${candidates.map(advisorCard).join('、')||'無符合候選'}；這是公式推算，沒有讀取暗牌。`);}
   // 將口訣能推得的牌加入候選組合；只有所有有效候選都有中獎組合時才支持加注。
   if(exact){const projected=[];
    for(const n of steps){const future=Array.from({length:7},(_,i)=>v.hand[i]??null);for(const [a,b] of [[0,4],[2,6]])if(Number.isInteger(future[a])&&future[b]===null)future[b]=formulaTarget(future[a],n);
     const hidden=Number.isInteger(future[5])?Array.from({length:54},(_,c)=>c).filter(c=>!future.includes(c)&&formulaTarget(c,n)===future[5]):[null];
     for(const candidate of hidden){const possible=[...future];possible[1]=candidate;const known=possible.filter(Number.isInteger);if(new Set(known).size===known.length)projected.push(bestVisible(known));}
    }
    formulaStrong=projected.length>0&&projected.every(p=>p?.multiplier>0);
    if(formulaStrong)result.prediction.push(`依本版已預留目標的口訣推演，候選組合均可形成：${[...new Set(projected.map(p=>p.name))].join('／')}。這是依已知規則推算，並非讀取未發牌。`);
   }
  }
  if(!exact)result.prediction.push('舊版牌局可能因防重複順延，公式目標只供參考。');
 }else{
  const pool=54-cards.length,match=[...counts.values()].reduce((sum,n)=>sum+4-n,0),suits=[0,1,2,3].map(s=>natural.filter(c=>Math.floor(c/13)===s).length),most=Math.max(...suits),suit=suits.indexOf(most);
  result.prediction.push(`下一張公開牌與任一已見點數相同的機會：${odds(match,pool)}，不含鬼牌。`);
  if(most)result.prediction.push(`目前最多的是 ${['♠','♥','♣','♦'][suit]}，共有 ${most} 張；下一張同花色：${odds(13-most,pool)}。`);
  result.prediction.push(`下一張是鬼牌：${odds(2-jokers,pool)}。以上是單張事件，彼此可能重疊，不是最終中獎率。`);
 }
 const naturalStrong=pairs.length>=2||[...counts.values()].some(n=>n>=3),strong=(best?.multiplier||0)>0||naturalStrong||formulaStrong;
 result.suggestion=v.credits<v.bet?'目前積分不足再加一份底注；可按「不加注」繼續，仍能完成本局。':strong?`${formulaStrong?'口訣推演已有有利組合':'已見有利組合'}；若願意增加投入，可考慮加注 ${v.bet} 分。保守選擇仍是不加注，新增押分只放大結算金額，不會改變發牌。`:`目前資訊還不足以支持加注；偏保守建議先按「不加注」，看下一批明牌再判斷。每次加注會多投入 ${v.bet} 分。`;
 return result;
}
