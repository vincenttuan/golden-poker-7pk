// 公開規則，同一份運算同時編入後端。以發牌前的積分決定級別，機率向下取到萬分之一。
export const challengeTiers=[
 [10000000,10,'高手','1,000 萬'],
 [50000000,20,'大師','5,000 萬'],
 [200000000,50,'賭王','2 億'],
 [2000000000,80,'賭神','20 億']
];
export function challengeRate(credits){
 if(!Number.isSafeInteger(credits)||credits<challengeTiers[0][0])return 0;
 for(let i=1;i<challengeTiers.length;i++){
  const [end,high]=challengeTiers[i];
  if(credits>=end)continue;
  const [start,low]=challengeTiers[i-1];
  // 最大乘積小於 2^53，整數積分可精確運算。
  return low*100+Math.floor((credits-start)*(high-low)*100/(end-start));
 }
 return challengeTiers[challengeTiers.length-1][1]*100;
}
export function challengeTitle(bp){
 const tier=challengeTiers.filter(([,low])=>bp>=low*100).pop();
 return tier?tier[2]:'新手';
}
