import test from 'node:test';
import assert from 'node:assert/strict';
import {ticketSlots,enrich} from '../scripts/source-parser.mjs';
import {discover} from '../discover.mjs';
import {addDays,matches} from '../core.mjs';
import {restoreProgramme} from '../programme.mjs';
const today='2026-12-23';
test('holiday selector, sold out, year boundary and unrelated titles',()=>{
 const rows=ticketSlots('Επιλογή εκδήλωσης Τετ, 23/12 18:00 McNEAL Sold out Παρ, 1/1/27 21:00 McNEAL Αθήνα Σαβ, 2/1/27 18:00 Other Επιλογή θέσης','McNeal',today);
 assert.deepEqual(rows.map(d=>d.raw),['2026-12-23T18:00','2027-01-01T21:00']);
 assert.equal(rows[0].soldOut,true);
 const e={title:'McNeal',start:'2026-10-07',end:'2026-11-09',endOpen:true,weekly:{},sources:[],reviews:[]};
 enrich(e,{title:e.title,url:'https://www.more.com/gr-el/theater/mcneal/',dates:rows,description:'',reviewLinks:[],reviews:[],cast:[]},{kind:'ticket',now:today+'T10:00Z'});
 assert.equal(e.end,'2027-01-01');assert.equal(e.start,'2026-10-07');
});
test('McNeal is searchable and dated',()=>{
 const e={id:'ath-10091042',title:'McNeal',endOpen:true,end:'2026-11-09',cast:[],category:'theatre'};
 restoreProgramme([e]);assert.equal(e.dates.length,55);
 assert.ok(matches(e,{category:'theatre',query:'mcneal',area:'all',period:'all',date:'2026-12-25'},today));
});
test('no repeat over eight days with sufficient choices',()=>{
 const h={},events=Array.from({length:60},(_,i)=>({id:String(i),title:'Play '+i,venue:'Stage '+i,dates:[{date:'2027-01-02'}],firstSeenAt:today}));
 for(let i=0;i<8;i++){
  const day=addDays(today,i),{sections}=discover(events,day,h);
  const ids=sections.flatMap(s=>s.picks.map(e=>e.id));assert.equal(new Set(ids).size,ids.length);
  h[day]=sections[0].picks.map(e=>e.id);
 }
 assert.equal(new Set(Object.values(h).flat()).size,48);
});