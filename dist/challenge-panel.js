import {challengeRate,challengeTiers,defaultRates,validRates} from './challenge.js?v=2';

// 牌桌只提示本局是否受積分影響，保留規則版本核對，避免跨版本誤扣分。
export function mountChallenge(anchor){
 const row=document.createElement('div');
 row.className='tier-bar';row.hidden=true;row.setAttribute('role','status');
 anchor.after(row);
 let bp=0,rules=null,eligible=false;
 function reset(){bp=0;rules=null;eligible=false;row.hidden=true;row.textContent='';}
 function update(state,idle,loaded,settings){
  if(!loaded){reset();return;}
  const next=settings??defaultRates;
  if(!validRates(next)){
   reset();row.hidden=false;row.textContent='正在同步發牌設定，請稍候。';return;
  }
  rules=next;eligible=state.credits>=challengeTiers[0][0];
  bp=idle?challengeRate(state.credits,rules.challenge):state.dealTerms?.bp??state.challengeBp??0;
  row.hidden=bp===0;
  const notice=bp>0?'高積分局可能強制未中獎。':'';
  if(row.textContent!==notice)row.textContent=notice;
 }
 return {update,reset,get bp(){return bp;},get ready(){return !!rules;},
  payload(){return eligible&&rules?{rateRevision:rules.revision,seenBp:bp}:{};}};
}
