import {CloudGameService,cloudView} from '../secure-service.js?v=2.1.4';
// 手機只提交動作；權威狀態、重送回執與跨分頁版本衝突沿用正式服務。
export class CloudTVSession {
  constructor({createService=(user)=>new CloudGameService(user),onChange=()=>{}}={}){
    this.createService=createService;this.onChange=onChange;this.epoch=0;this.state=null;this.ready=false;this.busy=false;
  }
  get canAct(){return this.ready&&!this.busy&&this.service?.enabled&&this.service.connected!==false&&!this.service.pending&&!this.service.quota?.remainingMs();}
  emit(){this.onChange(this);}
  accept(value){const next=cloudView(value);if(!this.state||next.revision>this.state.revision)this.state=next;this.ready=true;}
  async connect(user){
    this.close();const epoch=this.epoch;this.busy=true;this.emit();
    try{
      const service=this.service=this.createService(user);
      this.stop=service.subscribe(value=>{if(epoch!==this.epoch)return;if(this.ready&&!this.busy&&value)this.accept(value);this.emit();});
      const state=await service.load();if(epoch===this.epoch)this.accept(state);
    }
    finally{if(epoch===this.epoch){this.busy=false;this.emit();}}
  }
  async run(action,payload={}){
    if(!this.service||this.busy||action!=='load'&&!this.canAct)throw Error('雲端尚未就緒，請先確認上次操作。');
    const epoch=this.epoch,service=this.service,revision=this.state?.revision||0;this.busy=true;this.emit();
    try{const next=await service.execute(action,payload,revision);if(epoch!==this.epoch)throw Error('帳號已切換。');this.accept(next);return this.state;}
    catch(e){if(epoch===this.epoch&&service.latest)this.accept(service.latest);throw e;}
    finally{if(epoch===this.epoch){this.busy=false;this.emit();}}
  }
  close(){this.epoch++;this.stop?.();this.service?.dispose();this.stop=null;this.service=null;this.state=null;this.ready=false;this.busy=false;}
}
