// Public ticket timetable captured 23 Dec. Never override later source decisions.
const slots=[["2026-12-23","18:00",true],["2026-12-23","21:00",true],["2026-12-25","18:00",false],["2026-12-25","21:00",false],["2026-12-26","18:00",false],["2026-12-26","21:00",false],["2026-12-27","18:00",false],["2026-12-30","18:00",false],["2026-12-30","21:00",false],["2027-01-01","18:00",false],["2027-01-01","21:00",false],["2027-01-02","18:00",false],["2027-01-02","21:00",false],["2027-01-03","18:00",false],["2027-01-06","18:00",false],["2027-01-06","21:00",false],["2027-01-07","21:00",false],["2027-01-08","21:00",false],["2027-01-09","18:00",false],["2027-01-09","21:00",false],["2027-01-10","18:00",false],["2027-01-13","20:00",false],["2027-01-14","21:00",false],["2027-01-15","21:00",false],["2027-01-16","18:00",false],["2027-01-16","21:00",false],["2027-01-17","18:00",false],["2027-01-20","18:45",false],["2027-01-20","21:15",false],["2027-01-21","21:00",false],["2027-01-22","21:00",false],["2027-01-23","18:00",false],["2027-01-23","21:00",false],["2027-01-24","18:00",false],["2027-01-27","20:00",false],["2027-01-28","21:00",false],["2027-01-29","21:00",false],["2027-01-30","18:00",false],["2027-01-30","21:00",false],["2027-01-31","18:00",false],["2027-02-03","18:45",false],["2027-02-03","21:15",false],["2027-02-04","21:00",false],["2027-02-05","21:00",false],["2027-02-06","18:00",false],["2027-02-06","21:00",false],["2027-02-07","18:00",false],["2027-02-10","20:00",false],["2027-02-11","21:00",false],["2027-02-12","21:00",false],["2027-02-13","18:00",false],["2027-02-13","21:00",false],["2027-02-14","18:00",false],["2027-02-17","20:00",false],["2027-02-18","21:00",false]];
export function restoreProgramme(events){
 const e=events.find(x=>x.id==='ath-10091042');
 if(!e||!e.endOpen||e.end!=='2026-11-09'||['cancelled','postponed'].includes(e.programmeStatus)||e.dates?.some(d=>d.date>'2026-12-23'))return;
 e.dates=slots.map(([date,time,soldOut])=>({date,time,soldOut}));
 e.end=e.dates.at(-1).date;
 e.ticketUrl='https://www.more.com/gr-el/theater/mcneal/';
 e.scheduleText='Ειδικό πρόγραμμα ανά ημερομηνία · More.com';
 e.scheduleKnown=true;
 e.programmeSource=e.ticketUrl;
}
