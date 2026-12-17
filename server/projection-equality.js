// RTDB 會省略 null／空容器並重新排列物件鍵；相同投影不應因此重寫。
export function sameProjection(a,b){
  const normalize=value=>{
    if(value===null||value===undefined)return null;
    if(typeof value!=='object')return value;
    const entries=Object.keys(value).sort().map(k=>[k,normalize(value[k])]).filter(([,v])=>v!==null);
    return entries.length?Object.fromEntries(entries):null;
  };
  return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
}
