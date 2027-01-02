/* partmoor 0.102.0 online | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const ONLINE_DEFAULTS={waitMs:[5000,20000,60000,300000],mostMs:86400000,slot:'partmoor-online',};function createOnline(opts={}){const o={...ONLINE_DEFAULTS,...opts},store=()=>{try{return globalThis.localStorage;}catch{return null;}};let until=0,why='',failed=0,told=true;const tell=()=>{const now=Date.now()>=until;if(now!==told){told=now;o.on?.(now,now?'':why);}};function close(ms,because,keep){const end=Date.now()+Math.min(o.mostMs,Math.max(1000,ms));if(end<=until)return;until=end;why=because;if(keep&&o.slot)try{store()?.setItem(o.slot,String(until));}catch{}tell();}
try{const kept=Number(o.slot&&store()?.getItem(o.slot));if(kept>Date.now())close(kept-Date.now(),'full',false);}catch{}
const down=()=>close(o.waitMs[Math.min(failed++,o.waitMs.length-1)],'down',false);return{get isOnline(){return Date.now()>=until;},get until(){return until;},get why(){return Date.now()>=until?'':why;},async ask(send){if(Date.now()<until)return null;let r;try{r=await send();}catch{down();return null;}
if(r.status===429){const said=await r.clone().json().catch(()=>null),full=said?.error==='full',wait=Number(r.headers.get('retry-after'))*1000;close(full&&said.until>Date.now()?said.until-Date.now():wait>0?wait:60000,full?'full':'slow',full);return null;}
if(r.status>=500){down();return null;}
failed=0;tell();return r;},};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{ONLINE_DEFAULTS,createOnline});P.parts.online='0.102.0';})();
