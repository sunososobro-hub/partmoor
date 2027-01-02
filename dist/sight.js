/* partmoor 0.101.0 sight | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));function getLineShare(camera,target,{x,z,radius,bottom,top},margin){const dx=target.x-camera.x,dz=target.z-camera.z,long=dx*dx+dz*dz;const nearest=long>0?((x-camera.x)*dx+(z-camera.z)*dz)/long:0;const at=clamp(nearest,0,1);const spare=nearest>1?0:margin;const off=Math.hypot(camera.x+dx*at-x,camera.z+dz*at-z);if(off>radius+spare){return 0;}
const beside=off<=radius?1:1-(off-radius)/spare;const half=long>0?Math.sqrt(Math.max(0,(radius+spare)**2-off*off)/long):1;const from=camera.y+(target.y-camera.y)*clamp(nearest-half,0,1);const to=camera.y+(target.y-camera.y)*clamp(nearest+half,0,1);const gap=Math.max(0,bottom-Math.max(from,to),Math.min(from,to)-top);return beside*(gap===0?1:Math.max(0,1-gap/margin));}
function getSightShare(camera,targets,thing,{margin=0.3}={}){let share=0;for(const target of targets){share=Math.max(share,getLineShare(camera,target,thing,margin));}
return share;}
function easeSight(now,wanted,seconds,{inSeconds=0.15,outSeconds=0.4}={}){const lag=wanted>now?inSeconds:outSeconds;const next=lag>0?wanted+(now-wanted)*Math.exp(-seconds/lag):wanted;return Math.abs(next-wanted)<0.005?wanted:next;}
function createSight(){return new Map();}
function stepSight(sight,wanted,seconds,options){const shares=new Map(wanted);for(const id of new Set([...sight.keys(),...shares.keys()])){const next=easeSight(sight.get(id)??0,shares.get(id)??0,seconds,options);if(next>0){sight.set(id,next);}else{sight.delete(id);}}
return sight;}
function isLineFree(from,to,isSolid,step,skip){const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;const long=Math.hypot(dx,dy,dz);for(let along=step;along<long-skip;along+=step){const t=along/long;if(isSolid(from.x+dx*t,from.y+dy*t,from.z+dz*t)){return false;}}
return true;}
function findSightLift(camera,targets,isSolid,{maxLift=1.2,liftStep=0.2,maxPull=0.6,pullStep=0.2,step=0.15,skip=0.25}={}){const anchor=targets[0];const down=(point)=>Math.atan2(point.y-anchor.y,Math.hypot(point.x-anchor.x,point.z-anchor.z));const answer=(spot)=>({lift:spot.lift,pull:spot.pull,tilt:down(spot.point)-down(camera),seen:spot.count===targets.length});let best={lift:0,pull:0,count:-1,point:camera};const pulls=pullStep>0?Math.floor(maxPull/pullStep+1e-9):0;const lifts=liftStep>0?Math.floor(maxLift/liftStep+1e-9):0;for(let p=0;p<=pulls;p++){const pull=p*pullStep;const start={x:camera.x+(anchor.x-camera.x)*pull,y:camera.y+(anchor.y-camera.y)*pull,z:camera.z+(anchor.z-camera.z)*pull};for(let l=0;l<=lifts;l++){const lift=l*liftStep;const point={x:start.x,y:start.y+lift,z:start.z};if(lift>0&&(isSolid(point.x,point.y,point.z)||!isLineFree(start,point,isSolid,step,0))){break;}
const count=targets.filter(target=>isLineFree(point,target,isSolid,step,skip)).length;if(count>best.count){best={lift,pull,count,point};}
if(count===targets.length){return answer(best);}}}
return answer(best);}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{getSightShare,easeSight,createSight,stepSight,findSightLift});P.parts.sight='0.101.0';})();
