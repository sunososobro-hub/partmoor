/* partmoor 0.102.0 device | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const DEVICE_DEFAULTS={memory:6,cores:8,picture:8192,levels:{weak:2,medium:1,computer:0},};function classifyDevice({isPhone,memory,cores,largestPicture}={},opts={}){const o={...DEVICE_DEFAULTS,...opts};if(!isPhone)return'computer';return memory>=o.memory&&cores>=o.cores&&largestPicture>=o.picture?'medium':'weak';}
function readDevice(opts={}){const o={...DEVICE_DEFAULTS,...opts},env=o.env??globalThis;let isPhone=false;try{isPhone=!!env.matchMedia?.('(pointer: coarse)').matches;}catch{}
if(!isPhone)return{isPhone};const memory=env.navigator?.deviceMemory,cores=env.navigator?.hardwareConcurrency;let largestPicture;if(memory>=o.memory)try{const gl=env.document.createElement('canvas').getContext('webgl2');largestPicture=gl?.getParameter(gl.MAX_TEXTURE_SIZE)??undefined;gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}
return{isPhone,memory,cores,largestPicture};}
function createDevice(opts={}){const facts=readDevice(opts),tier=classifyDevice(facts,opts);return{...facts,tier,level:{...DEVICE_DEFAULTS.levels,...opts.levels}[tier]};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{DEVICE_DEFAULTS,classifyDevice,readDevice,createDevice});P.parts.device='0.102.0';})();
