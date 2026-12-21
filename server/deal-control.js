import {challengeRate} from '../dist/challenge.js';
import {evaluate,formulaDeck} from '../dist/engine.js';

// 公開挑戰僅使用固定版本的分段表。沿用單段計算供舊資料回歸測試。
export function dealControlRate(credits,policy){
  if(policy?.id==='public-v2')return policy.bp;
  if(policy?.id==='tier-v1')return challengeRate(credits);
  if(!policy||credits<=policy.threshold)return 0;
  // 門檻到上限之間線性增加；以萬分比計算，避免整數百分比造成明顯跳級。
  const span=policy.rampEnd-policy.threshold,progress=Math.min(span,credits-policy.threshold);
  // 先用整數比例運算，避免浮點誤差在級距邊界多跳或少跳一個萬分點。
  return Number(BigInt(progress)*BigInt(policy.lossPercent*100)/BigInt(span));
}
export function chooseServerDeal({credits,mode,policy,deck,formula,roll}){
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
