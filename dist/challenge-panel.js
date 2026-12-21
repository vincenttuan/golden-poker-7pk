import {challengeRate,challengeTiers,defaultRates,validRates} from './challenge.js?v=2';

export function challengeLabel(bp,tier=0){
 const name=challengeTiers[tier-1]?.[2]||'高手模式';
 return name+' · 強制未中獎 '+(bp/100)+'%';
}
export function mountChallenge(anchor){
 const row=document.createElement('div'),dialog=document.createElement('dialog');
 row.className='tier-bar';row.hidden=true;
 row.innerHTML='<span aria-live="polite"></span><button type="button" aria-haspopup="dialog">高手規則</button>';
 dialog.className='tier-rules';dialog.setAttribute('aria-labelledby','tier-title');
 dialog.innerHTML='<h2 id="tier-title">高手模式</h2><p>所有新局按發牌前的積分分級。傳統帶牌與隨機發牌使用同一張表。</p>'+
  '<table><thead><tr><th>稱號</th><th>發牌前積分</th><th>強制未中獎率</th></tr></thead><tbody></tbody></table>'+
  '<p>各級從左側門檻起算，機率在區間內等比例變化，扣底注前決定，整局固定。表列最新設定只適用於新局。</p>'+
  '<p>抽中時，系統會發出沒有獎分的牌組。其餘牌局仍可能自然落敗，實際未中獎率會更高。賠率與比倍不變。</p>'+
  '<strong></strong><footer><button type="button" autofocus>關閉</button></footer>';
 anchor.after(row);document.body.append(dialog);
 const label=row.querySelector('span'),open=row.querySelector('button');
 let shown=0,tier=0,rules=null,eligible=false;
 function reset(){shown=0;tier=0;eligible=false;row.hidden=true;if(dialog.open)dialog.close();}
 function update(state,idle,loaded,settings){
  if(!loaded){reset();return;}
  const next=settings??defaultRates;
  row.hidden=false;eligible=state.credits>=challengeTiers[0][0];
  if(!validRates(next)){
   rules=null;open.disabled=true;label.textContent='高手規則同步中，請稍後再發牌。';
   if(dialog.open)dialog.close();return;
  }
  open.disabled=false;
  if(!rules||rules.revision!==next.revision){
   rules=next;
   dialog.querySelector('tbody').innerHTML='<tr><th>新手</th><td>未滿 1,000 萬</td><td>0%</td></tr>'+challengeTiers.map(([, ,title,start],i)=>{
    const end=challengeTiers[i+1],rate=rules.challenge[i];
    return '<tr><th>'+title+'</th><td>'+start+(end?'～'+end[3]:'以上')+'</td><td>'+rate+'%'+(end?' → '+rules.challenge[i+1]+'%':'')+'</td></tr>';
   }).join('');
  }
  shown=idle?challengeRate(state.credits,rules.challenge):state.dealTerms?.bp??state.challengeBp??0;
  tier=idle?challengeTiers.filter(([low])=>state.credits>=low).length:state.dealTerms?.tier||0;
  row.classList.toggle('tier-active',shown>0);
  label.textContent=(idle?'下局 · ':'本局 · ')+challengeLabel(shown,tier);
  dialog.querySelector('strong').textContent=label.textContent;
 }
 open.onclick=()=>dialog.showModal();
 dialog.querySelector('button').onclick=()=>dialog.close();
 return {update,reset,get bp(){return shown;},get tier(){return tier;},get ready(){return !!rules;},
  payload(){return eligible&&rules?{rateRevision:rules.revision,seenBp:shown}:{};}};
}
