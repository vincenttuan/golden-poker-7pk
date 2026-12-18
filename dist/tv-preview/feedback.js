const KEY='7pk-tv-preview-feedback-v1';
export class Feedback{
  constructor({haptics=true,music=true}={}){
    this.settings={music:true,effects:true,haptics:true,musicVolume:.18,effectsVolume:.55};
    try{const s=JSON.parse(localStorage.getItem(KEY));for(const k of ['music','effects','haptics'])if(typeof s?.[k]==='boolean')this.settings[k]=s[k];for(const k of ['musicVolume','effectsVolume'])if(Number.isFinite(s?.[k]))this.settings[k]=Math.max(0,Math.min(1,s[k]));}catch{}
    this.allowHaptics=haptics;this.allowMusic=music;this.active=false;this.ctx=null;this.timer=null;this.voices=new Set();this.step=0;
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
    if(!this.allowMusic||!this.active||!this.settings.music||!this.ctx||this.ctx.state!=='running'||document.hidden||this.timer)return;
    // 原創 C 大調八小節循環：124 BPM、跳躍旋律與輕巧伴奏，避免陰沉的持續小調。
    const melody=[[72,76,79,76,81,79,76,74],[77,81,84,81,79,77,76,74],[74,79,83,79,81,79,77,74],[76,79,84,0,79,76,74,72],[77,81,84,86,84,81,79,77],[76,79,84,79,81,79,76,72],[74,77,79,83,86,83,79,77],[76,74,72,0,79,76,72,0]];
    const chords=[[48,52,55],[53,57,60],[55,59,62],[48,52,55],[53,57,60],[48,52,55],[55,59,62],[48,52,55]],eighth=60/124/2,hz=n=>440*2**((n-69)/12);
    const beat=()=>{const bar=Math.floor(this.step/8)%8,pos=this.step%8,chord=chords[bar],lead=melody[bar][pos],volume=this.settings.musicVolume;
      if(lead)this.note(hz(lead),0,eighth*.75,volume*.14,'triangle');
      if(pos%4===0)this.note(hz(chord[pos===0?0:2]-12),0,eighth*1.4,volume*.16,'sine');
      if(pos%2===1)for(const n of chord)this.note(hz(n),0,eighth*.38,volume*.035,'triangle');
      this.step=(this.step+1)%64;
    };
    beat();this.timer=setInterval(beat,eighth*1000);
  }
  play(kind){
    if(!this.settings.effects)return;
    if(kind==='lamp-small'||kind==='lamp-big'){this.note(kind==='lamp-small'?523.25:659.25,0,.065,this.settings.effectsVolume*.065,'sine');return;}
    const notes={button:[440],up:[660,880],down:[550,330],card:[180,1000],win:[523,659,784,1047],lose:[220,165,110],collect:[784,1047,1319],tie:[440,440],error:[260,260]}[kind]||[440];
    notes.forEach((f,i)=>this.note(f,i*.08,.13,this.settings.effectsVolume*.12,kind==='card'?'triangle':'sine'));
  }
  vibrate(pattern=45){if(!this.allowHaptics||!navigator.vibrate)return false;if(pattern!==0&&(!this.settings.haptics||document.hidden))return false;try{return navigator.vibrate(pattern);}catch{return false;}}
}
