// 熔斷只表示暫緩再試，不推測 Google 的每日額度何時重設。
const FETCH_QUOTA_KEY='URLFETCH_DAILY_BLOCK_UNTIL_V1';
const FETCH_QUOTA_PAUSE_MS=300000;
let fetchQuotaUntil=null;
let quotaFetchAttempts=0;
function quotaSignal(remainingMs){return {code:'resource-exhausted',reason:'google-urlfetch-daily',scope:'owner',retryAfterMs:Math.max(1,Math.min(FETCH_QUOTA_PAUSE_MS,remainingMs)),message:'Google 服務每日呼叫額度已用盡，請暫緩操作後再試；積分與待確認操作已保留。'};}
function quotaDetails(){return quotaSignal(fetchQuotaUntil-Date.now());}
function isDailyUrlFetchError(error){
  const message=String(error?.message||error);
  const daily=/Service invoked too many times(?: for one day)?:\s*(?:urlfetch|url fetch)(?:[.。\s]|$)/i.test(message)||/(?:單日叫用下列服務的次數過多|单日调用下列服务的次数过多|一天内调用下列服务的次数过多)[：:]\s*urlfetch(?:[.。\s]|$)/i.test(message);
  return daily&&!/short time|per second|短時間|短时间|每秒/i.test(message);
}
function assertFetchQuota(){
  if(fetchQuotaUntil===null)beginFetchRequest();
  if(fetchQuotaUntil>Date.now())throw Object.assign(new GameError('resource-exhausted',quotaDetails().message),quotaDetails());
}
function beginFetchRequest(){
  // 每次 HTTP 請求只讀一次 Properties；每個 fetch 不再重讀。
  const until=Number(PropertiesService.getScriptProperties().getProperty(FETCH_QUOTA_KEY));
  fetchQuotaUntil=Number.isSafeInteger(until)?until:0;assertFetchQuota();
}
function quotaAwareFetch(url,options){
  assertFetchQuota();
  try{quotaFetchAttempts++;trackPlayerFetch();return UrlFetchApp.fetch(url,options);}catch(error){
    // Google 的短時間節流、HTTP 429 與一般網路例外均不冒充每日額度耗盡。
    if(!isDailyUrlFetchError(error))throw error;
    trackPlayerQuotaExhaustion();
    fetchQuotaUntil=Date.now()+FETCH_QUOTA_PAUSE_MS;
    try{PropertiesService.getScriptProperties().setProperty(FETCH_QUOTA_KEY,String(fetchQuotaUntil));}catch{/* 本次請求仍停止後續 fetch；儲存失敗不改動帳務。 */}
    throw Object.assign(new GameError('resource-exhausted',quotaDetails().message),quotaDetails());
  }
}
