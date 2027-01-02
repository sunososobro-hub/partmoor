/* partmoor 0.102.0 soundlist | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const NUMBERS=['volume','near','range'];function read(entry){const e=typeof entry==='string'||Array.isArray(entry)?{files:entry}:entry||{},out={};const files=[].concat(e.files??e.file??[]).filter(f=>typeof f==='string'&&f);if(files.length)out.files=files;for(const k of NUMBERS)if(Number.isFinite(e[k])&&e[k]>=0)out[k]=e[k];return out;}
function createSoundList(o={}){const{sound,assets,urlOf=f=>f}=o;const onError=o.onError||((message,e)=>console.warn(`partmoor soundlist: ${message}`,e??''));const table=new Map(),loading=new Map(),missing=new Set();for(const[name,entry]of Object.entries(o.sounds||{})){const e=read(entry);if(e.files)table.set(name,{...e,group:entry.group});else onError(`no file for ${name}`);}
async function bytes(file){if(assets)return assets.load(file);let last=new Error('no address');for(const url of[].concat(urlOf(file))){try{const r=await fetch(url);if(!r.ok)throw new Error(`status ${r.status}`);return await r.arrayBuffer();}
catch(e){last=e;}}
throw last;}
async function fetched(file){try{const url=URL.createObjectURL(new Blob([await bytes(file)]));missing.delete(file);return url;}
catch(e){missing.add(file);onError(`did not load: ${file}`,e);return null;}}
async function bring(name,{files,...how}){const urls=(await Promise.all(files.map(fetched))).filter(Boolean);if(!urls.length)return false;try{return(await sound.load({[name]:{...how,files:urls}})).includes(name);}
finally{for(const url of urls)URL.revokeObjectURL(url);}}
function one(name){const e=table.get(name);if(!e){onError(`not in the list: ${name}`);return false;}
if(!loading.has(name))loading.set(name,bring(name,e).then(ok=>{if(!ok)loading.delete(name);return ok;}));return loading.get(name);}
return{get names(){return[...table.keys()];},get missing(){return[...missing];},get(name){const e=table.get(name);return e?{...e,files:[...e.files]}:null;},swap(entries){for(const[name,entry]of Object.entries(entries||{}))if(table.has(name))table.set(name,{...table.get(name),...read(entry)});},async load(names){const want=[...new Set(names===undefined?table.keys():[].concat(names))];const got=await Promise.all(want.map(one));return want.filter((_,i)=>got[i]);},};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{createSoundList});P.parts.soundlist='0.102.0';})();
