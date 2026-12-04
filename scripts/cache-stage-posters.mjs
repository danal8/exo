import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const dir=new URL('../posters/stn/',import.meta.url);
await mkdir(dir,{recursive:true});
const catalog=JSON.parse(await readFile(new URL('../data/catalog.json',import.meta.url)));
const mappingFile=new URL('index.json',dir);
const mapping=JSON.parse(await readFile(mappingFile,'utf8').catch(()=>'{}'));
const sources=new Set(catalog.events.map(e=>e.poster?.url).filter(u=>u?.startsWith('https://stn.gr/wp-content/uploads/')));
for(const path of ['main','club','plus']){
 const response=await fetch('https://stn.gr/'+path+'/',{signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Stage calendar HTTP '+response.status);
 const html=await response.text();
 for(const [,thumb] of html.matchAll(/background-image:\s*url\((https:\/\/stn\.gr\/wp-content\/uploads\/[^)]+-\d+x\d+\.jpe?g)\)/gi)){
  const original=thumb.replace(/-\d+x\d+(?=\.jpe?g$)/i,'');
  if(!sources.has(original)||mapping[original])continue;
  const r=await fetch(thumb,{signal:AbortSignal.timeout(15000)});
  if(!r.ok)continue;
  const bytes=Buffer.from(await r.arrayBuffer());
  if(bytes[0]!==255||bytes[1]!==216)continue;
  const name=createHash('sha256').update(bytes).digest('hex').slice(0,20)+'.jpg';
  await writeFile(new URL(name,dir),bytes);
  mapping[original]='./posters/stn/'+name;
 }
}
await writeFile(mappingFile,JSON.stringify(mapping,null,2)+'\n');
console.log(Object.keys(mapping).length+' local posters');
