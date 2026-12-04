import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {athensDate,normalize} from '../core.mjs';
import {text,safeUrl} from './source-parser.mjs';

const file=new URL('../data/catalog.json',import.meta.url);
const catalog=JSON.parse(await readFile(file,'utf8'));
const today=athensDate(),checked=new Date().toISOString();
const venues=[
 ['https://www.halfnote.gr','Half Note Jazz Club','Μετς'],
 ['https://gagarin205.gr','Gagarin 205','Αθήνα'],
 ['https://www.floyd.gr','Floyd','Αθήνα'],
 ['https://www.fuzzclub.gr','Fuzz Club','Ταύρος']
];
async function get(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r;
}
async function calendar([host,venue,area]){
 const rows=[];
 for(let page=1;page<=30;page++){
  const api=host+'/wp-json/tribe/events/v1/events?'+new URLSearchParams({start_date:today,per_page:50,page});
  const data=await (await get(api)).json();
  for(const e of data.events){
   if(e.status!=='publish'||e.is_virtual||e.venue?.city&&/thessalon|θεσσαλον/i.test(e.venue.city))continue;
   if(e.venue?.venue&&!normalize(e.venue.venue).includes(normalize(venue).split(' ')[0]))continue;
   const date=e.start_date.slice(0,10),time=e.start_date.slice(11,16);
   rows.push({title:text(e.title),venue,area,date,time:e.all_day||time==='00:00'?null:time,url:e.url,image:e.image?.url,description:text(e.excerpt)});
  }
  if(!data.next_rest_url||!data.events.length)break;
 }
 return rows;
}
async function stage(path,label){
 const base='https://stn.gr/'+path+'/';
 const html=await (await get(base)).text();
 const rows=[];
 for(const m of html.matchAll(/id="event_(\d+)" class="eventon_list_event([\s\S]*?)(?=id="event_\d+" class="eventon_list_event|$)/g)){
  const s=m[2],day=s.match(/itemprop="startDate" datetime="(\d{4})-(\d+)-(\d+)"/),title=s.match(/itemprop='name'>([^<]+)/);
  if(!day||!title)continue;
  const t=s.match(/class='evo_time'><span class='start'>(\d+):(\d+)\s*(am|pm)/i);
  const time=t?String(Number(t[1])%12+(t[3].toLowerCase()==='pm'?12:0)).padStart(2,'0')+':'+t[2]:null;
  rows.push({title:text(title[1]),venue:'Σταυρός του Νότου - '+label,area:'Νέος Κόσμος',date:[day[1],day[2].padStart(2,'0'),day[3].padStart(2,'0')].join('-'),time,url:base+'#event_'+m[1],image:s.match(/data-imgwidth=[^>]+?url\((https:[^)]+)/)?.[1]||s.match(/background-image:url\((https:[^)]+)/)?.[1]});
 }
 return rows;
}
function billingName(title){
 return normalize(title.split(/\s+\|\s+ΣΤΑΥΡΟΣ ΤΟΥ ΝΟΤΟΥ/i)[0].replace(/\s+\d+\s+χρόνια\s*$/iu,''));
}
const tasks=[...venues.map(v=>[v[1],calendar(v)]),...Object.entries({club:'Club',main:'Κεντρική Σκηνή',plus:'Plus'}).map(([p,l])=>[l,stage(p,l)])];
const results=await Promise.allSettled(tasks.map(t=>t[1]));
let read=0;
for(const [i,result] of results.entries()){
 if(result.status==='rejected'){console.warn(tasks[i][0],result.reason.message);continue;}
 console.log(tasks[i][0],result.value.length);
 for(const r of result.value){
  if(r.date<today||!r.title||!safeUrl(r.url))continue;
  read++;
  const key=normalize(r.title),venueKey=normalize(r.venue);
  let e=catalog.events.find(e=>e.category==='concert'&&(e.sources.some(s=>s.url===r.url)||(normalize(e.venue).includes(venueKey.split(' ')[0])&&
   (normalize(e.venue)===venueKey||e.dates?.some(d=>d.date===r.date))&&
   (billingName(e.title)===billingName(r.title)||normalize(e.title)===key||key.length>=8&&normalize(e.title).startsWith(key+' ')))));
  if(!e){
   const id='venue-'+createHash('sha256').update(venueKey+'|'+key+'|'+r.date).digest('hex').slice(0,16);
   e={id,title:r.title,venue:r.venue,area:r.area,address:'',category:'concert',genre:'Live μουσική',cast:[],reviews:[],sources:[],description:r.description||'',dates:[],start:r.date,end:r.date,scheduleKnown:true,season:r.date.slice(0,4)};
   catalog.events.push(e);
  }
  e.dates??=[];
  if(!e.dates.some(d=>d.date===r.date&&(!d.time||!r.time||d.time===r.time)))e.dates.push({date:r.date,...(r.time?{time:r.time}:{})});
  e.dates.sort((a,b)=>a.date.localeCompare(b.date));if(r.date<e.start)e.start=r.date;if(r.date>e.end)e.end=r.date;
  if(!e.sources.some(s=>s.url===r.url))e.sources.push({name:r.venue,url:r.url,kind:'official',lastCheckedAt:checked});
  if(!e.poster?.url&&safeUrl(r.image))e.poster={url:r.image,sourceUrl:r.url,authority:'official',kind:'poster'};
 }
}
if(!read)throw Error('No upcoming performances from venue calendars');
await writeFile(file,JSON.stringify(catalog,null,2)+'\n');
