import {cloudView} from '../secure-service.js?v=2.1.3';
export const canStart=s=>s.phase==='BET_INIT'||s.phase==='SHOWDOWN'&&s.win===0;
export const emptyState=()=>({revision:0,credits:0,bet:10,totalBet:0,win:0,phase:'BET_INIT',mode:'formula',hand:[],result:null,rounds:0,doubles:0,doubleCard:null,doubleOutcome:null,lastDaily:''});
export function view(state){
 const s=cloudView(state);
 // 明確白名單：不傳 receipts、UID、憑證或任何後端附加欄位。
 return {game:'7pk',preview:false,revision:s.revision,phase:s.phase,mode:s.mode,credits:s.credits,bet:s.bet,totalBet:s.totalBet,win:s.win,rounds:s.rounds,doubles:s.doubles,
 hand:s.hand.map((c,i)=>s.phase.startsWith('STAGE_')&&i===1?null:c),result:s.result?{id:s.result.id,name:s.result.name,multiplier:s.result.multiplier,indices:[...s.result.indices]}:null,
 formula:s.formula,formulaRules:s.formulaRules??null,doubleCard:s.doubleCard,doubleOutcome:s.doubleOutcome};
}
export function cue(before,after,action){
 if(action==='collect')return 'collect';
 if(action==='guess')return after.doubleOutcome==='tie'?'tie':after.doubleOutcome==='win'?'win':'lose';
 if(after.phase==='SHOWDOWN'&&before.phase!=='SHOWDOWN')return after.win>0?'win':'lose';
 return action==='daily'?null:'card';
}
