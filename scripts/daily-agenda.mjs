import {readFile,writeFile} from 'node:fs/promises';
import {athensDate,normalize,occurrences} from '../core.mjs';
import {links,text,parsePage} from './source-parser.mjs';

const guide='https://www.athinorama.gr/music';
const file=new URL('../data/catalog.json',import.meta.url);
const catalog=JSON.parse(await readFile(file,'utf8'));
const today=athensDate(), now=new Date().toISOString();
const formatter=new Intl.DateTimeFormat('el-GR',{weekday:'long',day:'2-digit',month:'long',timeZone:'UTC'});
const dates=new Map();
for(let offset=0;offset<7;offset++){
 const day=new Date(today+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+offset);
 dates.set(normalize(formatter.format(day).replace(/,/g,'')),day.toISOString().slice(0,10));
}
async function load(url){
 for(let attempt=0;;attempt++){
  try{const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('HTTP '+response.status);return await response.text();}
  catch(error){if(attempt)throw error;}
 }
}
const entries=new Map(), html=await load(guide);
for(const [,list] of html.matchAll(/<ul\b[^>]*class=["']panel-guide-list["'][^>]*>([\s\S]*?)<\/ul>/gi)){
 const heading=list.match(/<li class="title">([\s\S]*?)<\/li>/)?.[1];
 const date=dates.get(normalize(text(heading||'')));if(!date)continue;
 for(const {url,label} of links(list,guide)){
  if(!url.startsWith(guide+'/gig/'))continue;
  if(!entries.has(url))entries.set(url,{label,days:new Set()});
  entries.get(url).days.add(date);
 }
}
if(!entries.size)throw Error('No dated concert groups found in Athens agenda');
const stageRows=[];
try{
 const api=new URL('https://stagenews.gr/wp-json/tribe/events/v1/events');
 api.search=new URLSearchParams({start_date:today,end_date:[...dates.values()].at(-1)+' 23:59:59',per_page:50});
 for(let page=1;;page++){
  api.searchParams.set('page',page);
  const data=JSON.parse(await load(api));
  stageRows.push(...data.events.filter(e=>e.categories?.some(c=>normalize(c.name)===normalize('Συναυλίες Αθήνα'))));
  if(page>=data.total_pages||!data.events.length)break;
 }
}catch(error){console.warn('Stage News:',error.message);}
function includesName(a,b){return a.length>=5&&(' '+b+' ').includes(' '+a+' ');}
function sameSpelling(a,b){
 if(a===b)return true;
 const [short,long]=a.length<b.length?[a,b]:[b,a];
 if(short.length<7||long.length!==short.length+1)return false;
 return [...long].some((_,i)=>long.slice(0,i)+long.slice(i+1)===short);
}
const ticketCards=[];
const ticketBase='https://www.more.com/gr-el/tickets/music/';
try{
 const body=await load(ticketBase);
 for(const [,path,card] of body.matchAll(/<a\b[^>]*id="ItemLink"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
  const image=card.match(/data-original="([^"]+)"/)?.[1];
  const title=text(card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1]||'');
  const venue=text(card.match(/id="PlayVenue"[^>]*>([^<]+)/)?.[1]||'');
  if(image?.includes('/getattachment/')&&title&&venue)ticketCards.push({title:normalize(title),venue:normalize(venue),url:new URL(path,ticketBase).href,image:new URL(image,ticketBase).href});
 }
}catch(error){console.warn('Ticket artwork:',error.message);}
function pageTitle(html){return text(html?.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'');}
const issues=[];
for(const [url,{label,days}] of entries){
 const id='music-'+url.match(/-(\d+)\/?$/)?.[1];
 let detail;
 try{detail=await load(url);}catch(error){issues.push([url,error.message]);}
 const existing=catalog.events.find(e=>e.id===id||e.sources.some(s=>s.url===url));
 const halls=detail?[...detail.matchAll(/<h2 class="item-title">\s*<a href="\/music\/halls\/[^"]+">([\s\S]*?)<\/a>/g)].map(m=>text(m[1])):[];
 if(new Set(halls).size>1){issues.push([url,'multiple venues']);continue;}
 const matchTitle=normalize(pageTitle(detail)||label).replace(/κοτωνιασ/g,'κοτονιασ').replace(/κοτωνιας/g,'κοτονιας');
 const candidates=stageRows.filter(r=>days.has(r.start_date.slice(0,10))&&(includesName(matchTitle,normalize(text(r.title)))||includesName(normalize(text(r.title)),matchTitle)));
 const stage=candidates.length&&new Set(candidates.map(r=>r.venue?.venue)).size===1?candidates[0]:null;
 const venue=halls[0]||existing?.venue||text(stage?.venue?.venue);
 if(!venue){issues.push([url,'unknown venue']);continue;}
 const page=detail?parsePage(detail,url):{};
 const title=page.title||label;
 const name=normalize(title),place=normalize(venue);
 let event=existing||catalog.events.find(e=>e.category==='concert'&&e.dates?.some(d=>days.has(d.date))&&
 (sameSpelling(normalize(e.title),matchTitle)||name.length>=7&&normalize(e.title).startsWith(name+' '))&&
 (normalize(e.venue).includes(place)||place.includes(normalize(e.venue))));
 if(!event){
  const first=[...days][0];
  event={id,title,venue,category:'concert',genre:'Live μουσική',area:text(detail?.match(/<address>([^<]+)<\/address>/)?.[1]||'').split(',').at(-1)?.trim()||'Αθήνα',address:text(detail?.match(/<address>([^<]+)<\/address>/)?.[1]||''),description:text(detail?.match(/<div class="summary">\s*<p>([\s\S]*?)<\/p>/)?.[1]||''),cast:[],reviews:[],sources:[],dates:[],start:first,end:first,season:first.slice(0,4)};
  catalog.events.push(event);
 }
 if(!event.sources.some(s=>s.url===url))event.sources.push({name:'Αθηνόραμα · μουσική',url,kind:'publisher',lastCheckedAt:now});
 if(!event.poster?.url&&page.image)event.poster={url:page.image,sourceUrl:url,authority:'publisher',kind:'production-photo'};
 const cards=ticketCards.filter(c=>(includesName(name,c.title)||includesName(c.title,name))&&(c.venue===place||includesName(c.venue,place)||includesName(place,c.venue)));
 if(cards.length===1){
  if(!event.poster?.url)event.poster={url:cards[0].image,sourceUrl:cards[0].url,authority:'ticket',kind:'poster'};
  event.ticketUrl??=cards[0].url;
 }
 if(stage?.image?.url&&!event.poster?.url&&stage.image.url.startsWith('https://')){
  event.poster={url:stage.image.url,sourceUrl:stage.url,authority:'publisher',kind:'production-photo'};
 }
 if(!event.dates&&event.weekly)event.dates=occurrences(event,event.start,10000);
 event.dates??=[];
 event.dates=event.dates.filter(d=>!d.agendaUrl||d.agendaUrl!==url||d.date<today||days.has(d.date));
 for(const date of days){
  const confirmed=event.officialSchedule;
  if(confirmed&&date>=confirmed.from&&date<=confirmed.through&&!confirmed.days.includes(date))continue;
  if(!event.dates.some(d=>d.date===date)){
   const dm=date.slice(8)+'/'+date.slice(5,7);
   const blocks=detail?[...detail.matchAll(/<ul class="schedule-infos">([\s\S]*?)<\/ul>/g)].map(m=>text(m[1])):[];
   const block=blocks.find(b=>b.includes(dm));
   const clock=block?.match(/(?:^|\s)(\d{1,2})(?:[.:](\d{2}))?\s*(π\.μ\.|μ\.μ\.)/);
   const time=clock?String(+clock[1]%12+(clock[3]==='μ.μ.'?12:0)).padStart(2,'0')+':'+(clock[2]||'00'):null;
   event.dates.push({date,agendaUrl:url,...(time?{time}:{})});
  }
  if(date<event.start)event.start=date;if(date>event.end)event.end=date;
 }
 event.dates.sort((a,b)=>a.date.localeCompare(b.date));event.scheduleKnown=true;
}
for(const event of catalog.events){
 event.dates=event.dates?.filter(d=>!d.agendaUrl||![...dates.values()].includes(d.date)||entries.get(d.agendaUrl)?.days.has(d.date));
}
console.log('Agenda productions',entries.size,'exceptions',JSON.stringify(issues));
await writeFile(file,JSON.stringify(catalog,null,2)+'\n');
