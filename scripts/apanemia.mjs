import {readFile,writeFile} from 'node:fs/promises';
import {athensDate,normalize} from '../core.mjs';
import {links} from './source-parser.mjs';

const file=new URL('../data/catalog.json',import.meta.url);
const catalog=JSON.parse(await readFile(file,'utf8'));
const listing='https://www.vibero.gr/venues/291e5b2a-04df-403d-b230-3d2d1c6b067e';
async function html(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r.text();
}
const urls=new Set(links(await html(listing),listing).map(l=>l.url).filter(u=>/^https:\/\/www\.vibero\.gr\/events\/[\da-f-]+\/?$/.test(u)));
if(!urls.size)throw Error('Missing Apanemia listings');
for(const url of urls){
 let body;
 try{body=await html(url);}catch(error){console.warn(url,error.message);continue;}
 for(const [,raw] of body.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)){
  const show=JSON.parse(raw);
  if(show['@type']!=='Event'||show.location?.name!=='Μπουάτ Απανεμιά'||!show.eventStatus?.endsWith('/EventScheduled'))continue;
  const start=new Date(show.startDate),date=athensDate(start);
  if(date<athensDate())continue;
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Athens',hour:'2-digit',minute:'2-digit'}).format(start);
  const title=show.name==='Μπουάτ Απανεμία'?'Σαββατιάτικη μπουατική βραδιά':show.name;
  let event=catalog.events.find(e=>e.sources.some(s=>s.url===url)||(e.venue===show.location.name&&normalize(e.title)===normalize(title)));
  if(!event){
   event={id:'apanemia-'+url.split('/').at(-1),title,venue:show.location.name,area:'Πλάκα',address:'Μνησικλέους και Θόλου 4',category:'concert',genre:'Live μουσική',description:show.description||'',cast:(show.performer||[]).map(p=>p.name),sources:[],reviews:[],dates:[],start:date,end:date,scheduleKnown:true,season:date.slice(0,4)};
   catalog.events.push(event);
  }
  if(!event.sources.some(s=>s.url===url))event.sources.push({name:'Vibeρό',kind:'publisher',url,lastCheckedAt:new Date().toISOString()});
  if(!event.dates.some(d=>d.date===date&&d.time===time))event.dates.push({date,time});
  event.dates.sort((a,b)=>a.date.localeCompare(b.date));if(date>event.end)event.end=date;if(date<event.start)event.start=date;
  if(!event.poster?.url&&show.image?.[0]?.startsWith('https://'))event.poster={url:show.image[0],sourceUrl:url,kind:'poster',authority:'publisher'};
  console.log(date,time,title);
 }
}
await writeFile(file,JSON.stringify(catalog,null,2)+'\n');
