import {formulaTarget} from './engine.js?v=1.2.0';

function cardName(card){
  if(card>=52)return card===52?'紅鬼':'黑鬼';
  const rank=card%13+2;
  return ['黑桃♠','紅心♥','梅花♣','方塊♦'][Math.floor(card/13)]+({11:'J',12:'Q',13:'K',14:'A'}[rank]||rank);
}
// 僅從公開的第 1、3、5、6 格推算；絕不讀取第 2 格暗牌或剩餘牌堆。
// 公式目標不是保證發牌結果：撞到已用牌時，原引擎會順延。
export function formulaHints({hand=[],mode='formula',formula=null}={}){
  if(mode!=='formula')return ['目前為純隨機模式，口訣不適用；可在下一局發牌前切換傳統帶牌公式。'];
  const lines=[],steps=[1,2].includes(formula)?[formula]:[1,2];
  for(const [source,target] of [[0,4],[2,6]]){
    const card=hand[source];if(!Number.isInteger(card)||card<0||card>53)continue;
    const predictions=steps.map(n=>`${n===1?'一帶':'二帶'}【${cardName(formulaTarget(card,n))}】`).join('／');
    lines.push(`第 ${source+1} 格【${cardName(card)}】→ 第 ${target+1} 格公式目標：${predictions}（撞牌會順延）。`);
  }
  if(Number.isInteger(hand[4])&&Number.isInteger(hand[0])&&steps.length===1){
    const matches=formulaTarget(hand[0],steps[0])===hand[4];
    lines.push(`第 5 格已開【${cardName(hand[4])}】：${matches?'符合本局公式目標':'與公式目標不同，可能是防重複順延；不能據此判定另一種帶法'}。`);
  }
  if(Number.isInteger(hand[5])&&steps.length===1){
    const candidates=Array.from({length:54},(_,i)=>i).filter(c=>formulaTarget(c,steps[0])===hand[5]);
    lines.push(`第 6 格【${cardName(hand[5])}】逆算第 2 格候選：${candidates.map(cardName).join('、')}。僅為未計撞牌的候選，並非揭露暗牌。`);
  }
  if(!lines.length)lines.push('發牌後，這裡會依已公開的第 1、3 格顯示公式目標；第 6 格翻開後可練習逆算候選。');
  return lines;
}

export function setupCheatSheet({document}){
  const button=document.getElementById('cheatSheetButton'),panel=document.getElementById('cheatSheetPanel'),hints=document.getElementById('cheatSheetHints');
  return {
    toggle(){
      panel.hidden=!panel.hidden;
      button.setAttribute('aria-expanded',String(!panel.hidden));
      button.textContent=panel.hidden?'📖 帶牌口訣 (H)':'✖ 隱藏口訣 (H)';
    },
    update(view){
      hints.replaceChildren(...formulaHints(view).map(text=>{const p=document.createElement('p');p.textContent=text;return p;}));
    }
  };
}
