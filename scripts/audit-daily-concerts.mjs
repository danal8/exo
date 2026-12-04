import {appendFile,writeFile} from 'node:fs/promises';
import {athensDate,addDays,matches,normalize,venueKey} from '../core.mjs';
import {text} from './source-parser.mjs';

const today=athensDate(), tomorrow=addDays(today,1);
async function json(url){
 for(let attempt=1;;attempt++){
  try{
   const response=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache'}});
   if(!response.ok)throw Error('HTTP '+response.status);
   return await response.json();
  }catch(error){if(attempt===3)throw error;await new Promise(resolve=>setTimeout(resolve,attempt*1000));}
 }
}
function artist(title){
 return normalize(title.split(/\s+\|\s+ΣΤΑΥΡΟΣ ΤΟΥ ΝΟΤΟΥ/iu)[0].replace(/\bLive\b|\d+\s+χρόνια/giu,''));
}
function venueFamily(value){
 const place=normalize(value);
 if(place.startsWith(normalize('Μέγαρο Μουσικής')))return 'megaron';
 if(/^temple (athens|γκαζι)$/.test(place))return 'temple';
 return venueKey(value);
}
function similar(a,b){
 if(!a||!b)return false;
 return a===b||Math.min(a.length,b.length)>=5&&((' '+a+' ').includes(' '+b+' ')||(' '+b+' ').includes(' '+a+' '));
}
const api=new URL('https://stagenews.gr/wp-json/tribe/events/v1/events');
api.search=new URLSearchParams({start_date:today+' 00:00:00',end_date:tomorrow+' 23:59:59',per_page:50});
const external=new Map();
for(let page=1;;page++){
 api.searchParams.set('page',page);
 const data=await json(api);
 if(!Array.isArray(data.events)||!Number.isInteger(data.total_pages))throw Error('Unexpected Stage News response');
 for(const item of data.events){
  const day=item.start_date?.slice(0,10);
  if(![today,tomorrow].includes(day)||!item.categories?.some(c=>normalize(c.name)===normalize('Συναυλίες Αθήνα')))continue;
  external.set(item.id+'|'+day,{day,title:text(item.title),venue:text(item.venue?.venue),url:item.url});
 }
 if(page>=data.total_pages)break;
}
const catalog=await json('https://danal8.github.io/exo/data/catalog.json?audit='+Date.now());
const report=['# Έλεγχος live Αθήνας'];
let findings=0;
for(const day of [today,tomorrow]){
 const visible=catalog.events.filter(e=>matches(e,{date:day,period:'all',area:'all',category:'concert'},today));
 const comparison=[...external.values()].filter(e=>e.day===day);
 report.push('','## '+day,'','EXO '+visible.length+' · Stage News '+comparison.length,'');
 if(!comparison.length){report.push('- Η δεύτερη πηγή δεν έδωσε συναυλίες. Η κάλυψη παραμένει ανεπιβεβαίωτη.');findings++;}
 for(const item of comparison){
  const candidates=visible.filter(e=>similar(artist(e.title),artist(item.title)));
  if(candidates.some(e=>!item.venue||similar(venueFamily(e.venue),venueFamily(item.venue))))continue;
  report.push('- '+(candidates.length?'Έλεγχος χώρου':'Πιθανή παράλειψη')+' · '+item.title+' · '+(item.venue||'χωρίς αναγραφόμενο χώρο')+' · '+item.url);findings++;
 }
 for(let i=0;i<visible.length;i++){
  const a=visible[i];
  for(const b of visible.slice(i+1)){
   if(venueKey(a.venue)!==venueKey(b.venue)||!similar(artist(a.title),artist(b.title)))continue;
   report.push('- Πιθανή διπλοεγγραφή · '+a.title+' / '+b.title+' · '+a.venue+' ('+a.id+', '+b.id+')');findings++;
  }
 }
}
report.push('','Σύνολο ευρημάτων προς έλεγχο · '+findings);
const output=report.join('\n')+'\n';
await writeFile('concert-audit.md',output);
if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,output);
console.log(output);
