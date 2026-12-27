import {useEffect,useState} from 'react';
import {api,refresh,currentRecords,subscribe} from '../lib/session';
import {useLang} from '../lib/i18n';
import {formatTsh,getTimestampMs,getCurrentWeekWindow,type MemberLedger,type MobilePayment} from '../types/vicoba';

const east=10800000;
const target=360000;
export function savingsYear(year:number,member:MemberLedger,payments:MobilePayment[],records:Record<string,any>,now:number){
 const entries=payments.filter(p=>p.memberId===member.id&&p.category==='weekly_contribution'&&p.status!=='reversed');
 const pending=Object.entries(records).filter(([key,p])=>key.startsWith('weekly_confirmations/')&&p.memberId===member.id);
 return Array.from({length:12},(_,i)=>{
  const start=Date.UTC(year,i,1)-east,next=Date.UTC(year,i+1,1)-east,cutoff=Date.UTC(year,i+1,8)-east;
  const total=entries.filter(p=>p.contributionWeekStartMs===start).reduce((n,p)=>n+Number(p.amountTsh),0);
  const waiting=pending.some(([,p])=>p.contributionWeekStartMs===start&&p.status==='pending');
  const returned=pending.some(([,p])=>p.contributionWeekStartMs===start&&p.status==='returned');
  const state=total>=30000?'paid':waiting?'pending':now<start?'future':(getTimestampMs(member.joinedAt)||0)>=next?'prior':now>=cutoff?'late':returned?'returned':'due';
  return {start,month:new Date(start+east).toISOString().slice(0,7),due:new Date(cutoff).toISOString().slice(0,10),total,state};
 });
}

export default function SavingsProgress({member,payments,compact=false}:{member:MemberLedger;payments:MobilePayment[];compact?:boolean}){
 const {t}=useLang();
 const [records,setRecords]=useState(currentRecords);
 useEffect(()=>subscribe(()=>setRecords(currentRecords())),[]);
 const now=Date.now(),local=new Date(now+east),year=Math.max(2027,local.getUTCFullYear());
 const period=getCurrentWeekWindow(new Date(now));
 const [selection,select]=useState(period.weekLabel.slice(0,4)+'-'+Math.floor((Number(period.weekLabel.slice(5))-1)/3));
 const [y,q]=selection.split('-').map(Number);
 const [chosenYear,setChosenYear]=useState<number|null>(null);
 const calendarYear=chosenYear??year;
 const calendarRows=savingsYear(calendarYear,member,payments,records,now);
 const annual=savingsYear(year,member,payments,records,now);
 const saved=annual.reduce((sum,m)=>sum+m.total,0);
 const [fullYear,setFullYear]=useState(false);
 const [noticeText,setNoticeText]=useState('');
 const all=savingsYear(y,member,payments,records,now);
 const rows=fullYear?all:all.slice(q*3,q*3+3);
 async function consent(enabled:boolean){
  try{await api('/api/whatsapp',{enabled});await refresh();setNoticeText(t('Preference saved','Imehifadhiwa'))}
  catch(e){setNoticeText(String(e))}
 }
 const active=savingsYear(Number(period.weekLabel.slice(0,4)),member,payments,records,now).find(m=>m.start===period.startMs)!;
 const labels:Record<string,string>={paid:t('Verified','Imethibitishwa'),pending:t('Under review','Inakaguliwa'),due:t('Due','Inasubiri malipo'),late:t('Overdue','Imechelewa'),future:t('Upcoming','Inakuja'),prior:t('Before joining','Kabla ya kujiunga'),returned:t('Correction needed','Rekebisha')};
 const tone=(s:string)=>s==='paid'?'bg-green-100 text-green-900':s==='late'||s==='returned'?'bg-red-100 text-red-900':s==='due'||s==='pending'?'bg-yellow-100 text-yellow-900':'bg-stone-100 text-stone-600';
 const title=member.memberNumber+' · '+(fullYear?'January – December':'Q'+(q+1))+' '+y;
 const subtotal=rows.reduce((s,m)=>s+m.total,0);
 const missed=[...(year>2027?savingsYear(year-1,member,payments,records,now):[]),...annual].filter(m=>m.state==='late');
 const notice=missed.length?<p className="rounded-xl bg-red-100 text-red-900 p-3 text-sm">{t('Missed savings deadlines','Miezi ambayo malipo yalichelewa')} · {missed.map(m=>m.month).join(', ')}</p>:null;
 const reminder=['due','returned','pending'].includes(active.state)?<div role="status" className={'rounded-xl p-4 text-sm '+tone(active.state)}>
 <b>{active.month} · {labels[active.state]}</b> · {active.state==='pending'?t('Awaiting treasurer review. No need to resubmit.','Subiri uthibitisho wa mweka hazina. Usitume tena.'):t('Save at least TSh 30,000 by ','Weka angalau TSh 30,000 ifikapo ')+active.due+' · '+t('Late fine','Faini')+' TSh 5,000'}</div>:null;
 if(compact)return <>{notice}{reminder}</>;
 function download(){
  const table=[['Tujenge Hub',title],['Month / Mwezi','Deadline / Mwisho','Verified savings (TZS)','Status'],...rows.map(m=>[m.month,m.due,m.total,labels[m.state]]),['Total / Jumla','',subtotal,'']];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+table.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.download='Tujenge-'+member.memberNumber+'-'+y+(fullYear?'-annual':'-Q'+(q+1))+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 }
 return <section className="space-y-3">
 {notice}{reminder}
 <div className="rounded-2xl bg-white border p-5 space-y-3">
 <h2 className="font-bold">{year} · {t('Annual savings goal','Lengo la akiba ya mwaka')}</h2>
 <p>{formatTsh(saved)} / {formatTsh(target)} · {Math.floor(saved*100/target)}%</p>
 <progress className="w-full accent-green-800" max={target} value={Math.min(saved,target)}/>
 <p className="text-sm">{saved>=target?t('Goal reached','Umefikia lengo'):t('Remaining','Imebaki')+' · '+formatTsh(target-saved)}</p>
 </div>
 <section aria-labelledby="savings-calendar-title" className="overflow-hidden rounded-2xl border border-[#E5DEC9] bg-white shadow-xs">
  <div className="flex items-center justify-between gap-2 bg-[#165432] px-4 py-4 text-white">
   <div><h2 id="savings-calendar-title" className="font-bold text-lg">{t('My savings calendar','Kalenda ya akiba yangu')}</h2>
   <p className="text-xs mt-1 text-green-100">{calendarRows.filter(m=>m.state==='paid').length}/12 {t('months paid','miezi iliyolipwa')}</p></div>
   {year>2027?<select className="rounded-lg bg-white text-[#165432] p-2" aria-label={t('Calendar year','Mwaka')} value={calendarYear} onChange={e=>setChosenYear(Number(e.target.value))}>
   {Array.from({length:year-2026},(_,i)=><option value={year-i} key={i}>{year-i}</option>)}</select>:<strong>{calendarYear}</strong>}
  </div>
  <table className="w-full table-fixed text-left text-sm">
   <thead className="bg-[#FAF7F0] text-xs text-[#55635A]"><tr>
    <th scope="col" className="pl-3 py-3 w-[34%]">{t('Month','Mwezi')}</th>
    <th scope="col" className="text-right pr-2 w-[29%]">{t('Amount','Kiasi')} <span className="font-normal">(TSh)</span></th>
    <th scope="col" className="pl-2">{t('Status','Hali')}</th>
   </tr></thead>
   <tbody>{calendarRows.map(m=>{
    const status=m.state==='paid'?t('Paid','Imelipwa'):m.state==='pending'||m.state==='due'?t('Pending','Inasubiri'):labels[m.state];
    const dot=m.state==='paid'?'bg-green-600':m.state==='late'||m.state==='returned'?'bg-red-600':m.state==='pending'||m.state==='due'?'bg-yellow-400':'bg-white border border-stone-400';
    const amount=m.state==='prior'?'—':(m.state==='paid'?m.total:30000).toLocaleString('en-US');
    return <tr key={m.month} className="border-t border-[#EFEAE0]">
     <th scope="row" className="pl-3 py-3 font-semibold text-[13px] sm:text-sm">
      {new Date(m.start+east).toLocaleDateString(t('en-GB','sw-TZ'),{month:'long',timeZone:'UTC'})}
      {m.state!=='prior'&&m.state!=='paid'&&<span className="block text-[11px] font-normal text-[#55635A]">{t('Due','Mwisho')} {new Date(m.due).toLocaleDateString(t('en-GB','sw-TZ'),{day:'numeric',month:'short',timeZone:'UTC'})}</span>}
     </th>
     <td className="pr-2 text-right tabular-nums font-medium">{amount}{m.total>0&&m.total<30000&&<small className="block text-green-800">{m.total.toLocaleString('en-US')} {t('paid','imelipwa')}</small>}</td>
     <td className="pl-2 pr-1"><span className={'inline-flex max-w-full items-center gap-1.5 rounded-xl px-2 py-1 text-[11px] sm:text-xs font-semibold '+tone(m.state)}><span aria-hidden="true" className={'h-2.5 w-2.5 rounded-full shrink-0 '+dot}/>{status}</span>
      {m.state==='pending'&&<span className="block text-[11px] text-[#55635A]">{labels.pending}</span>}</td>
    </tr>
   })}</tbody>
  </table>
  <p className="border-t bg-[#FAF7F0] p-3 text-xs text-[#55635A]">{t('Paid months show verified savings. Other months show the minimum contribution.','Miezi iliyolipwa inaonyesha akiba iliyothibitishwa. Miezi mingine inaonyesha kiwango cha chini.')}</p>
 </section>
 <label className="block p-4 bg-white rounded-xl"><input type="checkbox" checked={!!records['_consent/'+member.id]?.enabled} onChange={e=>consent(e.target.checked)}/> {t('I agree to receive monthly Tujenge Hub WhatsApp payment reminders at my registered number. Uncheck to stop.','Nakubali kupokea vikumbusho vya malipo kwa WhatsApp kila mwezi. Ondoa tiki kusitisha.')} <small role="status">{noticeText}</small></label>
 <div id="quarterly-savings"  className="rounded-2xl bg-white border p-5 space-y-4">
 <style>{'@media print {body * {visibility:hidden} #quarterly-savings,#quarterly-savings * {visibility:visible} #quarterly-savings {position:absolute;inset:0 auto auto 0;width:100%;border:none} #quarterly-savings button,#quarterly-savings select {display:none}}'}</style>
 <h2 className="font-bold">Tujenge Hub · {fullYear?t('Annual savings summary','Muhtasari wa akiba ya mwaka'):t('Quarterly savings statement','Taarifa ya akiba ya robo mwaka')}</h2>
 <p>{member.fullName} · {title}</p>
 <button className="underline mr-3" onClick={()=>setFullYear(!fullYear)}>{fullYear?t('Quarterly view','Robo mwaka'):t('Year-end summary','Muhtasari wa mwaka')}</button>
 {fullYear&&<p>{t('Goal','Lengo')} · {formatTsh(target)} · {Math.floor(100*subtotal/target)}% · {rows.filter(m=>m.state==='paid').length}/12 {t('months paid','miezi iliyolipwa')}</p>}
 <select aria-label={t('Quarter','Robo mwaka')} className="border rounded-lg p-2" value={selection} onChange={e=>select(e.target.value)}>
 {Array.from({length:(year-2027+1)*4},(_,i)=><option hidden={fullYear&&i%4!==q} key={i} value={(2027+Math.floor(i/4))+'-'+i%4}>{fullYear?'':'Q'+(i%4+1)+' · '}{2027+Math.floor(i/4)}</option>)}</select>
 {rows.map(m=><div className="border-t pt-3 flex flex-wrap items-center justify-between gap-2 text-sm" key={m.month}>
 <div><b>{m.month}</b><p>{t('Deadline','Mwisho')} · {m.due}</p></div>
 <span className={'rounded-full px-3 py-1 '+tone(m.state)}>{labels[m.state]}</span><b>{formatTsh(m.total)}</b></div>)}
 <p className="font-bold">{t('Verified savings','Akiba iliyothibitishwa')} · {formatTsh(subtotal)}</p>
 <div className="flex gap-3 flex-wrap"><button onClick={download} className="bg-[#165432] text-white rounded-lg p-3">{t('Download CSV','Pakua CSV')}</button>
 <button className="border rounded-lg p-3" onClick={()=>window.print()}>{t('Print / Save PDF','Chapisha / Hifadhi PDF')}</button></div>
 </div></section>
}

export function GroupSavings({members,payments}:{members:MemberLedger[];payments:MobilePayment[]}){
 const {t}=useLang();
 const year=Math.max(2027,new Date(Date.now()+east).getUTCFullYear());
 const people=members.filter(m=>m.status==='active');
 const total=people.reduce((sum,m)=>sum+savingsYear(year,m,payments,{},Date.now()).reduce((a,b)=>a+b.total,0),0);
 const goal=people.length*target;
 if(!goal)return null;
 return <div className="rounded-2xl bg-white border p-5 mb-4"><h2 className="font-semibold">{t('Group savings','Akiba ya kikundi')} · {year} · {people.length} {t('active','hai')}</h2>
 <p className="font-bold text-lg">{formatTsh(total)} / {formatTsh(goal)} · {Math.floor(100*total/goal)}%</p>
 <progress className="w-full accent-green-800" max={goal} value={Math.min(total,goal)}/>
 <p className="text-xs">{t('Based on active members and verified deposits only.','Inajumuisha wanachama hai na akiba iliyothibitishwa pekee.')}</p></div>
}
