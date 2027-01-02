/* partmoor 0.101.0 interact | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const away=({x,z},me)=>{const turn=Math.atan2(z-me.z,x-me.x)-me.yaw;return Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)));};function pickInteraction(offers,me){let best=null,least=0;for(const offer of offers){const a=away(offer,me);if(!best||a<least){best=offer;least=a;}}
return best;}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{pickInteraction});P.parts.interact='0.101.0';})();
