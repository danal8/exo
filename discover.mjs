import {occurrences,addDays,normalize} from './core.mjs';
function hash(s){
 let h=2166136261;
 for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);
 return (h>>>0)/4294967296;
}
export function discover(list,today,history={}){
 const dow=new Date(today+'T12:00Z').getUTCDay();
 const sunday=addDays(today,(7-dow)%7),friday=addDays(sunday,-2);
 const rows=list.map(e=>{
  const dates=e.scheduleKnown===false?[]:occurrences(e,today,100).filter(x=>!x.soldOut);
  const a=e.audienceRatings?.find(x=>x.count>0&&Number.isFinite(x.value));
  const recent=e.firstSeenAt?.slice(0,10)>=addDays(today,-13);
  const premiere=e.category==='theatre'&&e.start>=addDays(today,-30)&&e.start<=addDays(today,30)&&!e.id.startsWith('auto-')&&!e.startEstimated;
  const quality=(a?(a.value/(a.scale||5)-.55)*a.count/(a.count+10):0)+Math.min(.16,(e.reviews?.length||0)*.08);
  const score=quality+.17*Number(recent)+.13*Number(premiere)+.45*hash(today+e.id)+(dates.length?1:0)+(e.poster?.url?.length? .08:0);
  return {e,dates,recent,premiere,score,quality,key:normalize(e.title)};
 }).sort((a,b)=>b.score-a.score);
 const available=rows.filter(r=>r.dates.length),used=new Set(),sections=[];
 function take(label,items,n=6){
  const venues=new Set(),picks=[];
  for(const r of items){
   if(used.has(r.key)||venues.has(r.e.venue))continue;
   picks.push(r.e);used.add(r.key);venues.add(r.e.venue);
   if(picks.length===n)break;
  }
  if(picks.length)sections.push({label,picks});
 }
 const prior=new Set(Object.entries(history).filter(([d])=>d<today&&d>=addDays(today,-7)).flatMap(([,ids])=>ids));
 const fixed=new Map((history[today]||[]).map((id,i)=>[id,i]));
 const priority=r=>fixed.get(r.e.id)??(prior.has(r.e.id)?20:10);
 const ranked=[...available].sort((a,b)=>priority(a)-priority(b));
 const varied=[];
 for(const tier of [10,20]){
  const pool=ranked.filter(r=>priority(r)===tier);
  const music=pool.filter(r=>r.e.category==='concert').slice(0,2);
  const plays=pool.filter(r=>r.e.category==='theatre').slice(0,4);
  varied.push(...plays.slice(0,2),...music.slice(0,1),...plays.slice(2),...music.slice(1),...pool);
 }
 take('Ξεχωρίζουν σήμερα',[...ranked.filter(r=>fixed.has(r.e.id)),...varied]);
 take('Μόλις προστέθηκαν',available.filter(r=>r.recent).sort((a,b)=>b.e.firstSeenAt.localeCompare(a.e.firstSeenAt)));
 take('Νέες πρεμιέρες',available.filter(r=>r.premiere));
 take('Αυτό το Σαββατοκύριακο',available.filter(r=>r.dates.some(d=>d.date>=friday&&d.date<=sunday)));
 take('Τελευταίες παραστάσεις',available.filter(({e})=>e.category==='theatre'&&!e.endOpen&&e.end<=addDays(today,10)&&e.verification?.state==='verified'&&['ticket','official'].includes(e.verification.kind)&&e.finalDateConfirmed===e.end));
 take('Αξίζει να ανακαλύψεις',available.filter(r=>r.quality>0&&(r.e.audienceRatings?.[0]?.count||0)<15));
 return {sections,ordered:rows.map(r=>r.e)};
}
