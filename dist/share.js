/* partmoor 0.102.0 share | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';async function copyText(text){try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true;}}catch{}
const back=document.activeElement,t=document.createElement('textarea');t.value=text;t.readOnly=true;t.style.cssText='position:fixed;left:0;top:0;opacity:0;font-size:16px';document.body.append(t);let ok=false;try{t.select();t.setSelectionRange(0,text.length);ok=document.execCommand('copy');}catch{}
t.remove();back?.focus?.({preventScroll:true});return ok;}
async function shareIt({title,text,url,files}={},{sheet}={}){const has=typeof navigator.share==='function',use=has&&(sheet??matchMedia('(pointer: coarse)').matches);if(use){const data={};if(title)data.title=title;if(text)data.text=text;if(url)data.url=url;if(files?.length)try{if(navigator.canShare?.({files}))data.files=files;}catch{}
try{await navigator.share(data);return'shared';}catch(e){if(e?.name==='AbortError')return'closed';}}
const words=[text,url].filter(Boolean).join('\n')||title;return words&&await copyText(words)?'copied':'failed';}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{copyText,shareIt});P.parts.share='0.102.0';})();
