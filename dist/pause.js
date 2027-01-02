/* partmoor 0.100.0 pause | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';function createPause(opts={}){const doc=opts.document||document,reasons=new Set();let was=false;function sound(on){try{const a=opts.audio?.();if(!a||a.state==='closed')return;if(on?a.state!=='running':a.state==='running')(on?a.resume():a.suspend())?.catch?.(()=>{});}catch{}}
function apply(){const now=reasons.size>0;if(now===was)return;was=now;sound(!now);opts.onChange?.(now,[...reasons]);}
const vis=()=>{if(doc.hidden){if(opts.whenHidden?.()!==false){reasons.add('hidden');apply();}}
else if(opts.autoResume){reasons.delete('hidden');apply();}};doc.addEventListener('visibilitychange',vis);return{get paused(){return was;},get reasons(){return[...reasons];},add(why){reasons.add(why);apply();},remove(why){reasons.delete(why);apply();},resume(){reasons.clear();apply();sound(true);},destroy(){doc.removeEventListener('visibilitychange',vis);},};}
function createClock(maxStep=0.05){let last=null;return{tick(ms){const dt=last===null?0:Math.min(maxStep,Math.max(0,(ms-last)/1000));last=ms;return dt;},reset(){last=null;},};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{createPause,createClock});P.parts.pause='0.100.0';})();
