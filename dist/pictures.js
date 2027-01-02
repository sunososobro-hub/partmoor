/* partmoor 0.101.0 pictures | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';function fitPicture(width,height,widest){const scale=Math.min(1,widest/width);return{width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};}
async function shrinkPicture(blob,options,widest){const full=await createImageBitmap(blob,options),scale=Math.min(1,widest/full.width);const width=Math.max(1,Math.round(full.width*scale)),height=Math.max(1,Math.round(full.height*scale));if(width===full.width)return full;const small=await createImageBitmap(full,{...options,resizeWidth:width,resizeHeight:height,resizeQuality:'high'});full.close();return small;}
const PICTURES_WORK=`
const canvases = new Map();
async function read({ url, size, flipped }) {
  const response = await fetch(url, { cache: 'force-cache' });   // the page has just loaded it, so it does not come over the network again
  if (!response.ok) throw new Error(response.status);
  const image = await createImageBitmap(await response.blob());
  if (!canvases.has(size)) canvases.set(size, new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true }));
  const c = canvases.get(size);
  c.setTransform(1, 0, 0, flipped ? -1 : 1, 0, flipped ? size : 0); c.clearRect(0, 0, size, size); c.drawImage(image, 0, 0, size, size); image.close();
  return c.getImageData(0, 0, size, size).data;
}
addEventListener('message', async ({ data }) => {
  const result = await (data.blob ? shrink(data.blob, data.options, data.widest) : read(data)).catch(() => null);
  postMessage({ id: data.id, result }, result ? [result.buffer || result] : []);
});`;function createPictures(){const waiting=new Map();let worker=null,broken=false,count=0;function giveUp(){broken=true;worker=null;for(const done of waiting.values())done(null);waiting.clear();}
function helper(){if(worker||broken)return worker;try{if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')throw new Error('no worker');const url=URL.createObjectURL(new Blob([`const shrink = ${shrinkPicture.toString()};${PICTURES_WORK}`],{type:'text/javascript'}));worker=new Worker(url);worker.addEventListener('error',giveUp);worker.addEventListener('message',({data})=>{waiting.get(data.id)?.(data.result);waiting.delete(data.id);});}catch{broken=true;worker=null;}
return worker;}
const ask=job=>new Promise(done=>{const w=helper();if(!w)return done(null);const id=++count;waiting.set(id,done);w.postMessage({...job,id});});return{read(url,size,flipped=false){let full=url;try{full=new URL(url,globalThis.location?.href).href;}catch{}
return ask({url:full,size,flipped});},async open(blob,options={},widest=Infinity){return(Number.isFinite(widest)?await ask({blob,options,widest}):null)??shrinkPicture(blob,options,widest);},};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{fitPicture,shrinkPicture,createPictures});P.parts.pictures='0.101.0';})();
