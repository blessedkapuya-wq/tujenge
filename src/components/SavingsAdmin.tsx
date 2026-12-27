import {useState} from 'react';
import {api,refresh} from '../lib/session';
import {useLang} from '../lib/i18n';
import {getCurrentWeekWindow,buildWhatsAppUrl,type MemberLedger,type MobilePayment} from '../types/vicoba';
import {fetchMemberPrivatePii} from '../lib/vicobaService';
import {savingsYear} from './SavingsProgress';
export function drafts(members:MemberLedger[],payments:MobilePayment[],records:Record<string,any>,now:number){
 const local=new Date(now+10800000);
 if(now<Date.UTC(2027,1,5,6)||local.getUTCDate()>7||local.getUTCDate()<5||(local.getUTCDate()===5&&local.getUTCHours()<9))return [];
 const period=getCurrentWeekWindow(new Date(now));
 return members.filter(m=>m.status==='active'&&records['_consent/'+m.id]?.enabled).flatMap(m=>{
  const row=savingsYear(Number(period.weekLabel.slice(0,4)),m,payments,records,now).find(r=>r.start===period.startMs);
  if(!row||!['due','returned'].includes(row.state))return [];
  const month=new Date(row.start+10800000).toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
  const deadline=new Date(row.due).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  const message=`Hi ${m.fullName.split(' ')[0]} 👋

Just a friendly reminder to save at least *TSh 30,000 for ${month}* by *${deadline}*. A TSh 5,000 fine applies after the deadline.

Once you’ve paid, please submit your payment confirmation through Tujenge Hub 👇
https://tujenge.blessedkapuya.workers.dev/

Thank you for saving with us. 💚
Sarah | Tujenge Hub`;
  return [{m,message}];
 });
}
export default function SavingsAdmin({members,payments,records}:{members:MemberLedger[],payments:MobilePayment[],records:Record<string,any>}){
 const {t}=useLang();
 const [history,setHistory]=useState<any>(null);
 const [msg,setMsg]=useState('');
 const [recipient,setRecipient]=useState({id:'',phone:''});
 const [busy,setBusy]=useState(false);
 async function load(){try{setHistory(await api('/api/history'))}catch(e){setMsg(String(e))}}
 async function restore(row:any){
  if(!window.confirm(t('Replace financial records with the snapshot BEFORE this change? All later financial entries will be rolled back. A backup of current balances will be kept.','Rejesha kumbukumbu kabla ya mabadiliko haya? Miamala yote iliyofuata itaondolewa. Nakala ya sasa itahifadhiwa.')+' #'+row.rev))return;
  setBusy(true);
  try{await api('/api/history',{rev:row.rev,expected:history.revision});await refresh();setMsg(t('Financial records restored.','Kumbukumbu zimerejeshwa.'))}
  catch(e){setMsg(String(e))}finally{await load();setBusy(false)}
 }
 async function prepare(id:string){
  try{const data=await fetchMemberPrivatePii(id);if(!data?.phone)throw Error('Missing phone number');setRecipient({id,phone:data.phone})}catch(e){setMsg(String(e))}
 }
 const due=drafts(members,payments,records,Date.now());
 const currentYear=Math.max(2027,new Date(Date.now()+10800000).getUTCFullYear());
 const [year,setYear]=useState(currentYear);
 const totals=members.map(m=>{
  const months=savingsYear(year,m,payments,records,Date.now());
  return {m,paid:months.filter(r=>r.state==='paid').length,total:months.reduce((s,r)=>s+r.total,0)};
 });
 const annualTotal=totals.reduce((s,r)=>s+r.total,0);
 function exportYear(){
  const csv=[['Member number','Year','Months paid','Verified savings (TZS)'],...totals.map(r=>[r.m.memberNumber,year,r.paid,r.total]),['Total',year,'',annualTotal]].map(row=>row.join(',')).join('\r\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='Tujenge-'+year+'-members.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 }
 return <section className="space-y-4 text-sm">
 <details className="rounded-xl border bg-white p-4">
 <summary className="cursor-pointer font-semibold">{t('Annual savings by member','Akiba ya mwaka kwa kila mwanachama')} · {year}</summary>
 <select className="p-2 my-3 border rounded-lg" aria-label={t('Report year','Mwaka')} value={year} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:currentYear-2026},(_,i)=><option key={i}>{currentYear-i}</option>)}</select>
 {totals.map(({m,paid,total})=><div className="flex flex-wrap justify-between gap-2 py-3 border-t" key={m.id}><span>{m.memberNumber} · {m.fullName} · {paid}/12</span><b>TSh {total.toLocaleString('en-US')}</b></div>)}
 <p className="font-bold border-t py-3">{t('Verified total','Jumla iliyothibitishwa')} · TSh {annualTotal.toLocaleString('en-US')}</p>
 <button onClick={exportYear} className="underline">{t('Download by member number','Pakua kwa namba ya mwanachama')} (CSV)</button>
 </details>
 <details className="border rounded-xl bg-white p-4"><summary className="cursor-pointer font-semibold">{t('WhatsApp reminders','Vikumbusho vya WhatsApp')} ({due.length})</summary>
 <p className="my-3">{t('Drafts appear on the 5th at 9 a.m. EAT through the 7th. Review each and tap Send in WhatsApp. Automatic delivery is off.','Ujumbe huandaliwa kuanzia tarehe 5 saa tatu asubuhi hadi tarehe 7. Kagua na utume mwenyewe kwa WhatsApp.')}</p>
 {due.map(({m,message})=><div key={m.id} className="border-t py-3"><b>{m.memberNumber} · {m.fullName}</b><p className="whitespace-pre-line my-3">{message}</p>
 {recipient.id===m.id?<a className="underline" rel="noreferrer" target="_blank" href={buildWhatsAppUrl(message,recipient.phone)}>WhatsApp · {m.maskedPhone}</a>:<button className="underline" onClick={()=>prepare(m.id)}>{t('Prepare WhatsApp link','Andaa kiungo')}</button>}</div>)}</details>
 <details onToggle={e=>{if(e.currentTarget.open)void load()}} className="border rounded-xl bg-white p-4"><summary className="cursor-pointer font-semibold">{t('Activity & financial backups','Historia na nakala za fedha')}</summary>
 <p className="my-3">{t('Latest 100 changes and 30 financial restore points. Restoring replaces all later financial records. Accounts and invitations stay unchanged.','Mabadiliko 100 ya mwisho na nakala 30 za fedha. Kurejesha huondoa miamala iliyofuata bila kubadili akaunti na mialiko.')}</p>
 <button onClick={load} className="underline">{t('Refresh history','Onyesha historia mpya')}</button>
 {history?.log.map((r:any)=><div key={r.rev} className="py-3 border-t break-words">
 <b>#{r.rev} · {r.event.replace(/([a-z])([A-Z])/g,'$1 $2')}</b>
 <p>{new Date(r.at).toLocaleString('en-GB',{timeZone:'Africa/Dar_es_Salaam'})} EAT · {members.find(m=>m.uid===r.actor)?.memberNumber||r.actor}</p>
 <p>{r.detail}</p>
 {!!r.backup&&<button disabled={busy} className="text-red-800 underline py-2" onClick={()=>restore(r)}>{t('Restore before this change','Rejesha kabla ya mabadiliko haya')}</button>}</div>)}</details>
 {msg&&<p role="status">{msg}</p>}</section>
}
