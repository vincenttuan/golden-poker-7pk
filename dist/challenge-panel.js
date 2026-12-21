import {challengeRate,challengeTitle,challengeTiers} from './challenge.js?v=1';

export function challengeLabel(bp){
 return challengeTitle(bp)+'挑戰 · 強制未中獎 '+(bp/100)+'%';
}
export function mountChallenge(anchor,onChange){
 const row=document.createElement('div'),dialog=document.createElement('dialog');
 row.className='tier-bar';row.hidden=true;
 row.innerHTML='<span aria-live="polite"></span><button type="button" aria-haspopup="dialog">高分挑戰 · 規則</button>';
 const rows=challengeTiers.map(([,rate,title,start],i)=>{
  const next=challengeTiers[i+1];
  return '<tr><th>'+title+'</th><td>'+start+(next?'～'+next[3]:'以上')+'</td><td>'+rate+'%'+(next?' → '+next[1]+'%':'')+'</td></tr>';
 }).join('');
 dialog.className='tier-rules';dialog.setAttribute('aria-labelledby','tier-title');
 dialog.innerHTML='<h2 id="tier-title">高分挑戰</h2><p>自選單局挑戰，使用正式積分。一般模式不套用強制未中獎。</p>'+
  '<table><thead><tr><th>稱號</th><th>發牌前積分</th><th>強制未中獎率</th></tr></thead><tbody><tr><th>新手</th><td>未滿 1,000 萬</td><td>0%</td></tr>'+rows+'</tbody></table>'+
  '<p>各級從左側門檻起算，機率隨積分等比例上升，最高 80%。扣底注前決定，整局固定。</p>'+
  '<p>抽中時，系統會發出沒有獎分的牌組。其餘牌局仍可能自然落敗，實際未中獎率會更高。帶牌和隨機兩種發牌都適用，賠率與比倍不變。</p>'+
  '<strong></strong><footer><button type="button" autofocus>關閉</button><button type="button" class="tier-join"></button></footer>';
 anchor.after(row);document.body.append(dialog);
 const label=row.querySelector('span'),open=row.querySelector('button'),join=dialog.querySelector('.tier-join');
 let selected=null,available=false,revision=-1,shown=0,rate=0,seen=-1;
 function update(state,idle,canChoose,loaded){
  if(!loaded||!idle||revision!==state.revision)selected=null;
  revision=state.revision;
  if(!loaded){row.hidden=true;if(dialog.open)dialog.close();return;}
  if(dialog.open&&seen!==revision)dialog.close();
  rate=challengeRate(state.credits);
  available=idle&&canChoose&&rate>0;
  shown=idle?(selected!==null?rate:0):(state.challengeBp||0);
  row.hidden=false;
  row.classList.toggle('tier-active',!!shown);
  label.textContent=shown?(idle?'下局 · ':'本局 · ')+challengeLabel(shown):rate?'一般模式 · '+challengeTitle(rate)+'級可挑戰':'1,000 萬分解鎖高分挑戰';
  open.textContent=shown&&idle?'取消挑戰 / 規則':available?'高分挑戰':'挑戰規則';
  join.hidden=!available;
  join.textContent=selected!==null?'改回一般模式':'只挑戰下一局';
  dialog.querySelector('strong').textContent=shown?label.textContent:available?'選擇後 · '+challengeLabel(rate):label.textContent;
 }
 open.onclick=()=>{seen=revision;dialog.showModal();};
 dialog.querySelector('button').onclick=()=>dialog.close();
 join.onclick=()=>{
  if(!available||seen!==revision)return;
  selected=selected===null?revision:null;
  dialog.close();onChange();
 };
 return {update,reset(){selected=null;shown=0;if(dialog.open)dialog.close();},
  get bp(){return shown;},get selected(){return selected!==null;},
  payload(){return selected===null?{}:{challenge:'tier-v1'};}};
}
