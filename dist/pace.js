/* partmoor 0.102.0 pace | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(()=>{'use strict';const PACE_DEFAULTS={slackMs:4,under:3,longestMs:1000,lowFps:40,highFps:55,};function pickRate(states,usual=null){for(const[on,rate]of states)if(on)return rate;return usual;}
function freeTime(gap,rate,load,opts={}){const o={...PACE_DEFAULTS,...opts};if(gap>1000/rate+o.slackMs)return gap;const work=Math.max(load?.code||0,load?.card||0);return work>0&&work<=1000/o.highFps?Math.max(1,work):2000/(o.lowFps+o.highFps);}
function createPace(opts={}){const o={...PACE_DEFAULTS,...opts},covers=new Map();let due=null,last=null,gap=0,held=null,count=0,owed=0;function run(ms,rate){gap=last===null?0:Math.max(0,ms-last);last=ms;held=rate;return true;}
return{get gap(){return gap;},take(ms,rate=null,how=null){if(!(rate>0)){due=ms;return run(ms,null);}
if(how?.minGapMs>0){const since=last===null?-1:ms-last;if(since>=0&&since<how.minGapMs)return false;due=ms;return run(ms,rate);}
const every=1000/rate;if(due===null){due=ms+every;return run(ms,rate);}
if(ms<due-o.slackMs&&due-ms<=every+o.slackMs)return false;due=Math.abs(ms-due)<=o.slackMs?due+every:ms+every;return run(ms,rate);},cover(who,how){if(how)covers.set(who,how);else covers.delete(who);},wantsPicture(){if(!covers.size){count=0;return true;}
for(const how of covers.values())if(how==='all')return false;return count++%o.under===0;},ticks(load){if(held===null||!gap||gap>o.longestMs){owed=0;return 1;}
owed+=gap/freeTime(gap,held,load,o);const n=Math.floor(owed);owed-=n;return n;},};}
const P=globalThis.Partmoor??={parts:{}};Object.assign(P,{PACE_DEFAULTS,pickRate,freeTime,createPace});P.parts.pace='0.102.0';})();
