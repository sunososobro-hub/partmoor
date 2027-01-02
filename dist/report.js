/* partmoor 0.101.0 report | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';function createReport({url='/api/report',timeoutMs=8000,perDay=5,slot='partmoor-report'}={}){let sent=[];const recent=()=>{try{const kept=JSON.parse(localStorage.getItem(slot));if(Array.isArray(kept))sent=kept;}catch{}
return sent=sent.filter(at=>Date.now()-at<86400e3);};return{async send(data,note='',shot=''){if(recent().length>=perDay)return{error:'slow'};try{const r=await fetch(url,{method:'POST',body:JSON.stringify({data,note,...(shot?{shot}:{})}),credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(timeoutMs)});const answer=await r.json().catch(()=>null);if(r.ok&&typeof answer?.code==='string'){sent=[...recent(),Date.now()];try{localStorage.setItem(slot,JSON.stringify(sent));}catch{}
return{code:answer.code};}
return{error:['slow','full','big'].includes(answer?.error)?answer.error:'off'};}catch{return{error:'off'};}},};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{createReport});P.parts.report='0.101.0';})();
