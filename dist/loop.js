/* partmoor 0.100.0 loop | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const LOOP_DEFAULTS={step:1/60,longest:.1,};function createLoop(opts={}){const o={...LOOP_DEFAULTS,...opts},later=o.request||(f=>requestAnimationFrame(f)),never=o.cancel||(i=>cancelAnimationFrame(i));let last=null,pool=0,ticket=0,round=0,running=false,time=0,steps=0;const once=dt=>{o.update?.(dt);time+=dt;steps++;};const loop={get running(){return running;},get time(){return time;},get steps(){return steps;},start(){if(running)return;running=true;last=null;again(++round);},stop(){running=false;never(ticket);},frame(ms){const dt=last===null?0:Math.min(o.longest,Math.max(0,(ms-last)/1000));last=ms;if(o.paused?.()){if(o.drawPaused)o.draw?.(0,o.step?Math.min(1,pool/o.step):1,ms);return;}
if(!o.step){if(dt)once(dt);o.draw?.(dt,1,ms);return;}
pool+=dt;while(pool>=o.step-1e-9){pool=Math.max(0,pool-o.step);once(o.step);if(o.paused?.()){pool=0;break;}}
o.draw?.(dt,pool/o.step,ms);},};function again(mine){ticket=later(ms=>{if(!running||mine!==round)return;try{loop.frame(ms);}catch(e){if(!o.onError){running=false;throw e;}o.onError(e);}
if(running&&mine===round)again(mine);});}
return loop;}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{LOOP_DEFAULTS,createLoop});P.parts.loop='0.100.0';})();
