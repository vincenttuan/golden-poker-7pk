import {evaluate,formulaDeck} from '../dist/engine.js';

// 數值由 Apps Script 私有屬性注入，不接受玩家提交的設定。
export function chooseServerDeal({credits,mode,policy,deck,formula,roll}){
  const times=formula();
  const active=!!policy&&credits>policy.threshold;
  const controlledLoss=active&&roll()<policy.lossPercent;
  const control={id:active?'high-score':'standard',active,...(policy?{threshold:policy.threshold,lossPercent:policy.lossPercent}:{}),controlledLoss};
  for(let attempt=0;attempt<128;attempt++){
    const candidate=deck();
    // 檢查實際採用的帶牌結果，再將原洗牌交給引擎；不可重複套用口訣。
    const hand=(mode==='formula'?formulaDeck(candidate,times):candidate).slice(0,7);
    if(!controlledLoss||evaluate(hand).multiplier===0)return {deck:candidate,formula:times,control};
  }
  // 抽選失敗時不扣分、不提交牌局，避免悄悄放寬已決定的條件。
  throw new Error('Unable to prepare server deal');
}
