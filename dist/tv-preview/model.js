import {freshState,reduceAction,publicState,validSaved} from '../engine.js';
export const canStart=s=>s.phase==='BET_INIT'||s.phase==='SHOWDOWN'&&s.win===0;
export function initial(){return freshState();}
// 隔離 UI 試玩：只在控制手機計算；絕不呼叫正式計分 API、排行榜或寫入 Firebase。
export function act(state,action,payload={},random={}){
  if(!['deal','advance','collect','guess'].includes(action))throw Error('不支援的測試動作。');
  return {...reduceAction(state,action,payload,random),revision:state.revision+1};
}
export function view(state){
  const s=publicState(state);
  return {game:'7pk',preview:true,revision:s.revision,phase:s.phase,mode:s.mode,
    credits:s.credits,bet:s.bet,totalBet:s.totalBet,win:s.win,rounds:s.rounds,doubles:s.doubles,
    hand:s.hand,result:s.result?{id:s.result.id,name:s.result.name,multiplier:s.result.multiplier,indices:[...s.result.indices]}:null,
    formula:s.formula,formulaRules:s.formulaRules??null,doubleCard:s.doubleCard,doubleOutcome:s.doubleOutcome};
}
export function restore(value){if(!validSaved(value))throw Error('測試存檔無法還原，原資料未改動。');return value;}
export function cue(before,after,action){
  if(action==='collect')return 'collect';
  if(action==='guess')return after.doubleOutcome==='tie'?'tie':after.doubleOutcome==='win'?'win':'lose';
  if(after.phase==='SHOWDOWN'&&before.phase!=='SHOWDOWN')return after.win>0?'win':'lose';
  return 'card';
}
export function demonstration(scene){
  let s=act(initial(),'deal',{bet:10,mode:'formula'},{deck:Array.from({length:54},(_,i)=>i),formula:1});
  s=act(s,'advance',{raise:true});
  if(scene==='double'){s=act(s,'advance',{raise:false});s=act(s,'advance',{raise:false});}
  return s;
}
