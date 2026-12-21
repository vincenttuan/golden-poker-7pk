// 正式版公開規則，與 Apps Script 共用。所有百分比以發牌前的積分計算。
export const challengeTiers=[
 [10000000,10,'高手','1,000 萬'],
 [50000000,20,'大師','5,000 萬'],
 [200000000,50,'賭王','2 億'],
 [2000000000,80,'賭神','20 億']
];
export const defaultRates={revision:0,challenge:[10,20,50,80]};
export function validRates(v){
 const percent=x=>Number.isInteger(x)&&x>=0&&x<=100;
 return !!v&&Number.isSafeInteger(v.revision)&&v.revision>=0&&
  Array.isArray(v.challenge)&&v.challenge.length===4&&[0,1,2,3].every(i=>percent(v.challenge[i])&&(!i||v.challenge[i]>=v.challenge[i-1]));
}
export function challengeRate(credits,curve=defaultRates.challenge){
 if(!Number.isSafeInteger(credits)||credits<challengeTiers[0][0])return 0;
 for(let i=1;i<challengeTiers.length;i++){
  const end=challengeTiers[i][0],start=challengeTiers[i-1][0];
  if(credits<end)return curve[i-1]*100+Math.floor((credits-start)*(curve[i]-curve[i-1])*100/(end-start));
 }
 return curve[3]*100;
}
export function challengeTitle(credits){
 const tier=challengeTiers.filter(([low])=>credits>=low).pop();
 return tier?tier[2]:'新手';
}
