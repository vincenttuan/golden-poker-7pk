const KEY='7pk-tv-preview-feedback-v1';
export class Feedback{
  constructor({haptics=true}={}){
    this.settings={music:true,effects:true,haptics:true,musicVolume:.18,effectsVolume:.55};
    try{const s=JSON.parse(localStorage.getItem(KEY));for(const k of ['music','effects','haptics'])if(typeof s?.[k]==='boolean')this.settings[k]=s[k];for(const k of ['musicVolume','effectsVolume'])if(Number.isFinite(s?.[k]))this.settings[k]=Math.max(0,Math.min(1,s[k]));}catch{}
    this.allowHaptics=haptics;this.active=false;this.ctx=null;this.timer=null;this.voices=new Set();this.step=0;
    document.addEventListener('visibilitychange',()=>{if(document.hidden){this.stop();this.vibrate(0);}else this.sync();});
  }
  async unlock(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return false;this.ctx??=new C();await this.ctx.resume();this.sync();return this.ctx.state==='running';}catch{return false;}}
  save(patch){Object.assign(this.settings,patch);try{localStorage.setItem(KEY,JSON.stringify(this.settings));}catch{}this.stop();this.sync();if(!this.settings.haptics)this.vibrate(0);}
  setActive(active){if(this.active===active){this.sync();return;}this.active=active;this.stop();this.sync();}
  stop(){clearInterval(this.timer);this.timer=null;for(const o of this.voices){try{o.stop();}catch{}}this.voices.clear();}
  note(f,t,d,g,type='triangle'){
    if(!this.ctx||this.ctx.state!=='running'||document.hidden||!this.active)return;
    const o=this.ctx.createOscillator(),a=this.ctx.createGain(),start=this.ctx.currentTime+t;
    o.type=type;o.frequency.setValueAtTime(f,start);a.gain.setValueAtTime(0,start);a.gain.linearRampToValueAtTime(g,start+.008);a.gain.exponentialRampToValueAtTime(.00001,start+d);
    o.connect(a);a.connect(this.ctx.destination);this.voices.add(o);o.onended=()=>{this.voices.delete(o);o.disconnect();a.disconnect();};o.start(start);o.stop(start+d+.03);
  }
  sync(){
    if(!this.active||!this.settings.music||!this.ctx||this.ctx.state!=='running'||document.hidden||this.timer)return;
    const beat=()=>{const chord=[[220,261.63,329.63],[174.61,220,261.63],[146.83,174.61,220],[164.81,207.65,246.94]][Math.floor(this.step/16)%4];this.note(chord[this.step%3],0,.22,this.settings.musicVolume*.09);if(this.step%4===0)this.note(chord[0]/2,0,.38,this.settings.musicVolume*.12);this.step++;};
    beat();this.timer=setInterval(beat,150);
  }
  play(kind){
    if(!this.settings.effects)return;
    const notes={button:[440],up:[660,880],down:[550,330],card:[180,1000],win:[523,659,784,1047],lose:[220,165,110],collect:[784,1047,1319],tie:[440,440],error:[260,260]}[kind]||[440];
    notes.forEach((f,i)=>this.note(f,i*.08,.13,this.settings.effectsVolume*.12,kind==='card'?'triangle':'sine'));
  }
  vibrate(pattern=45){if(!this.allowHaptics||!navigator.vibrate)return false;if(pattern!==0&&(!this.settings.haptics||document.hidden))return false;try{return navigator.vibrate(pattern);}catch{return false;}}
}
