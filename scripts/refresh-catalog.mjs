import {restoreProgramme} from '../programme.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parsePage,links,enrich,safeUrl,identityMatches,futureDates} from './source-parser.mjs';
import {athensDate,normalize} from '../core.mjs';
const root=new URL('../',import.meta.url),now=new Date().toISOString(),today=athensDate();
const catalog=JSON.parse(await readFile(new URL('data/catalog.json',root),'utf8'));
restoreProgramme(catalog.events);
try{
 const details=JSON.parse(await readFile(new URL('data/details.json',root),'utf8'));
 for(const e of catalog.events){const d=details[e.id];if(!d)continue;
  for(const key of ['description','cast','duration','credits','phone'])if(d[key]&&(!e[key]||Array.isArray(e[key])&&!e[key].length))e[key]=d[key];
  for(const r of d.additionalReviews||[])if(!e.reviews.some(x=>x.url===r.url))e.reviews.push(r);
 }
}catch{}
const report={startedAt:now,checked:0,enriched:0,verified:0,added:0,failures:[],changes:[],candidates:[],discovery:[]};
const cache=new Map(),hostNext=new Map(),hostErrors=new Map();let requests=0;
const budget=Number(process.env.EXO_PAGE_BUDGET||2350);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const directSeeds=['https://plyfa.space/events/','https://www.livenation.com.gr/'];
const extraSources=new Map([
 ['www.ticketservices.gr','ticket'],['ticketservices.gr','ticket'],
 ['www.monopoli.gr','publisher'],['stagenews.gr','publisher'],['www.stagenews.gr','publisher']
]);
report.hosts={};
const allowed=new Set([...extraSources.keys(),...directSeeds.map(url=>new URL(url).hostname),'www.more.com','tickets.public.gr','www.athinorama.gr',...catalog.events.flatMap(e=>e.sources.filter(s=>s.kind==='official').map(s=>new URL(s.url).hostname))]);
function canonical(url){
 return url.replace(/^https:\/\/www\.more\.com\/(?:gr-el\/)?(?:tickets\/)?(theater|music)\/([^/?#]+)\/?$/,'https://www.more.com/gr-el/$1/$2/');
}
const retryAt=new Map();
async function request(url){
 url=safeUrl(url);if(url)url=url.replace(/^(https:\/\/(?:www\.)?more\.com|https:\/\/tickets\.public\.gr)\/(theater|music)\//,'$1/gr-el/tickets/$2/');if(!url||!allowed.has(new URL(url).hostname))throw Error('unsupported-host');
 url=canonical(url);if(cache.has(url))return cache.get(url);
 const task=(async()=>{
  const bucket=new URL(url).hostname+(/\/venues\//.test(new URL(url).pathname)?':venues':/\/tickets\/|\/(theater|music)\//.test(new URL(url).pathname)?':tickets':':pages');
  if((hostErrors.get(bucket)||0)>=6){
   if(Date.now()<retryAt.get(bucket))throw Error('source-temporarily-unavailable');
   hostErrors.set(bucket,5);retryAt.set(bucket,Date.now()+90000);
  }
  if(++requests>budget)throw Error('page-budget');
  const host=new URL(url).hostname,delay=Math.max(0,(hostNext.get(host)||0)-Date.now());hostNext.set(host,Date.now()+delay+450);await wait(delay);
  const stats=report.hosts[host]??={requested:0,parsed:0,denied:0};stats.requested++;
  const response=await fetch(url,{headers:{'User-Agent':'exo-catalog/1.0 (+https://github.com/danal8/exo)','Accept-Language':'el-GR,el;q=0.9'},signal:AbortSignal.timeout(18000)});
  if(response.status===403)stats.denied++;
  if(!response.ok)throw Error('HTTP '+response.status);
  if(!allowed.has(new URL(response.url).hostname))throw Error('redirect-to-protection');
  const html=await response.text();if(html.length>8000000)throw Error('page-too-large');
  const page=parsePage(html,url);if(page.blocked)throw Error('access-protection');stats.parsed++;hostErrors.set(bucket,0);return {html,page};
 })().catch(error=>{const u=new URL(url),bucket=u.hostname+(/\/venues\//.test(u.pathname)?':venues':/\/tickets\/|\/(theater|music)\//.test(u.pathname)?':tickets':':pages');if(!['source-temporarily-unavailable','page-budget','HTTP 404','HTTP 410'].includes(error.message)){
 const errors=(hostErrors.get(bucket)||0)+1;hostErrors.set(bucket,errors);
 if(errors>=6)retryAt.set(bucket,Date.now()+90000);
 }throw error});cache.set(url,task);return task;
}
const kindOf=url=>extraSources.get(new URL(url).hostname)||baseKind(url);
const baseKind=url=>/more\.com|tickets\.public\.gr/.test(new URL(url).hostname)?'ticket':new URL(url).hostname==='www.athinorama.gr'?'publisher':'official';
const sourceUrls=e=>[...new Set([e.ticketUrl,...e.sources.map(s=>s.url)].filter(Boolean))];
const alternate=url=>{try{const u=new URL(url);if(u.hostname==='www.more.com'&&u.pathname.includes('/tickets/')){u.hostname='tickets.public.gr';return u.href}if(u.hostname==='tickets.public.gr'){u.hostname='www.more.com';return u.href}}catch{}};
async function update(event){
 const before=JSON.stringify(event),urls=sourceUrls(event);
 for(const u of [...new Set([...urls,...urls.map(alternate).filter(Boolean)])]){
  try{
   const {html}=await request(u);const page=parsePage(html,u,event.title);report.checked++;
   if(page.ticketUrl&&kindOf(u)!=='ticket'){
    try{const destination=await request(page.ticketUrl);if(destination.page.blocked||!identityMatches(event,destination.page))page.ticketUrl=null;}
    catch{page.ticketUrl=null;}
   }
   const result=enrich(event,page,{now,kind:kindOf(u)});
   if(result.reason)report.failures.push({id:event.id,url:u,reason:result.reason});
  }catch(error){report.failures.push({id:event.id,url:u,reason:error.message})}
 }
 if(JSON.stringify(event)!==before){report.enriched++;report.changes.push({id:event.id,title:event.title})}
 if(report.changes.length%25===0)console.log('Progress',report.checked,'source pages;',report.enriched,'updated productions');
 if(event.verification?.checkedAt===now&&event.verification.state==='verified')report.verified++;
}
async function pool(items,fn){let cursor=0;await Promise.all(Array.from({length:4},async()=>{while(cursor<items.length)await fn(items[cursor++])}))}
const seeds=[...directSeeds,'https://www.athinorama.gr/theatre/guide/all/','https://www.athinorama.gr/music/guide/','https://www.more.com/gr-el/tickets/theater/','https://www.more.com/gr-el/tickets/music/','https://tickets.public.gr/gr-el/tickets/theater/','https://tickets.public.gr/gr-el/tickets/music/','https://www.fuzzclub.gr/events/','https://www.floyd.gr/events/','https://www.gazarte.gr/events/','https://barakididotou.gr/events/'];
const discovered=new Map();
for(const seed of seeds){
 try{
  const {html}=await request(seed);
  const found=links(html,seed).filter(l=>/\/theatre\/performance\/|\/music\/(?:concert|gig|event)\/|\/(?:tickets|gr-el)\/(?:theater|music)\/[^/?]+|\/events?\/[^/?]+/.test(new URL(l.url).pathname));
  report.discovery.push({url:seed,checkedAt:now,links:found.length,status:'ok'});found.forEach(l=>{if(!directSeeds.includes(seed)||new URL(l.url).hostname===new URL(seed).hostname)discovered.set(l.url,l)});
 }catch(error){report.discovery.push({url:seed,status:'failed',reason:error.message})}
}
// Give newly discovered productions a share of the request budget before rechecking existing pages.
const existing=catalog.events.slice().sort((a,b)=>Number(b.endOpen&&b.end<today)-Number(a.endOpen&&a.end<today));
const known=new Set(catalog.events.flatMap(sourceUrls).map(canonical));
const unseen=[...new Map([...discovered.values()].map(l=>[canonical(l.url),l])).values()].filter(l=>!known.has(canonical(l.url)));
const inspect=async l=>{
 try{
  const {page}=await request(l.url);
  const sameTitle=catalog.events.filter(e=>identityMatches(e,page));
  const matching=sameTitle.filter(e=>(e.endOpen&&normalize(e.title)===normalize(page.title)&&page.location?.name&&normalize(page.location.name)===normalize(e.venue)&&futureDates(page,today).length&&e.season===today.slice(0,4)+'–'+(+today.slice(0,4)+1))||page.dates.some(d=>d.raw.slice(0,10)>=e.start&&d.raw.slice(0,10)<=e.end)&&(
    normalize(page.location?.name)===normalize(e.venue)||
    kindOf(l.url)==='official'&&e.sources.some(s=>s.kind==='official'&&new URL(s.url).hostname===new URL(l.url).hostname)));
  if(matching.length===1){const result=enrich(matching[0],page,{now,kind:kindOf(l.url)});if(result.changed){report.enriched++;report.changes.push({id:matching[0].id,title:matching[0].title,fields:result.fields})}return}
  if(sameTitle.length){report.candidates.push({url:l.url,title:page.title,reason:'existing-title-requires-production-match'});return}
  const dates=futureDates(page,today).filter(d=>d.status==='EventScheduled'),loc=page.location;
  const address=typeof loc?.address==='string'?loc.address:loc?.address?.streetAddress;
  const city=normalize(typeof loc?.address==='object'?loc.address.addressLocality:'');
  const localVenue=catalog.events.find(e=>normalize(e.venue)===normalize(loc?.name));
  const inAthens=localVenue||/αθην|athens|πειραι|piraeus|ταυρο|tavros|μοσχατ|moschato|μαρουσ|marous/.test(city);
  if(!page.title||!loc?.name||!dates.length||!inAthens){report.candidates.push({url:l.url,title:page.title,reason:'needs-location-or-future-dates'});return}
  const id='auto-'+createHash('sha256').update(l.url).digest('hex').slice(0,14);
  const event={id,firstSeenAt:now,startEstimated:true,title:page.title,category:/theater|theatre/.test(l.url)?'theatre':'concert',genre:/theater|theatre/.test(l.url)?'Θέατρο':'Live μουσική',venue:loc.name,area:localVenue?.area||loc.address?.addressLocality||'Αθήνα',address:address||'',cast:[],description:'',start:dates[0].date,end:dates.at(-1).date,dates:dates.map(({status,...d})=>d),sources:[],reviews:[],ticketUrl:kindOf(l.url)==='ticket'?l.url:page.ticketUrl,season:today.slice(0,4)+'–'+(+today.slice(0,4)+1)};
  enrich(event,page,{now,kind:kindOf(l.url)});catalog.events.push(event);known.add(l.url);report.added++;
 }catch(error){report.failures.push({url:l.url,reason:error.message})}
};
const fresh=unseen.filter(l=>/theater|theatre/.test(l.url));
const offset=Math.floor(Date.now()/21600000)*180%Math.max(1,fresh.length);
const batch=new Set([...fresh.slice(offset),...fresh.slice(0,offset)].slice(0,180));
await pool([...batch],inspect);
await pool(existing,update);
await pool(unseen.filter(l=>!batch.has(l)),inspect);
report.coverage={total:catalog.events.length,descriptions:catalog.events.filter(e=>e.description).length,posters:catalog.events.filter(e=>e.poster?.url).length,editorial:catalog.events.filter(e=>e.reviews.length||e.editorialRatings?.length||e.reviewLinks?.length).length,audience:catalog.events.filter(e=>e.audienceRatings?.length).length,verifiedThisRun:report.verified};
report.finishedAt=new Date().toISOString();catalog.refresh={checkedAt:now,reportUrl:'./data/refresh-report.json',...report.coverage};
await writeFile(new URL('data/catalog.json',root),JSON.stringify(catalog,null,2)+'\n');
await writeFile(new URL('data/refresh-report.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({checked:report.checked,enriched:report.enriched,added:report.added,failures:report.failures.length,coverage:report.coverage}));
if(report.checked===0)console.warn('::warning::No existing source pages parsed. Checking independent calendars.');
console.log('Source coverage',JSON.stringify(report.hosts));
