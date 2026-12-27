import {useEffect,useState} from 'react';
import {api,refresh,currentRecords,subscribe} from '../lib/session';
import {useLang} from '../lib/i18n';
import {formatTimestamp,formatTsh,monthAfter,type MobilePayment} from '../types/vicoba';

function download(data:Blob,name:string){
 const link=document.createElement('a');link.href=URL.createObjectURL(data);link.download=name;
 document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function Receipt({payment:p}:{payment:MobilePayment}){
 const {t}=useLang();
 if(!['confirmed','adjusted'].includes(p.status)||(p.category==='weekly_contribution'&&!(p as any).verifiedBy))return null;
 function save(){
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1300;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#faf7f0';c.fillRect(0,0,1080,1300);c.fillStyle='#165432';c.fillRect(0,0,1080,390);
  function line(value:string,x:number,y:number,size:number,color:string,strong=false){
   c.fillStyle=color;c.font=(strong?'bold ':'')+size+'px sans-serif';c.fillText(value,x,y,920);
  }
  line('Tujenge Hub',78,105,58,'white',true);
  line(t('PAYMENT RECEIPT','RISITI YA MALIPO'),80,182,28,'#ffcf89',true);
  line(formatTsh(p.amountTsh),76,310,84,'white',true);
  const month=(n:number)=>new Date(monthAfter(p.contributionWeekStartMs!,n)+10800000).toISOString().slice(0,7);
  const period=p.contributionWeekStartMs?month(0)+((p.savingsMonths||1)>1?' – '+month(p.savingsMonths!-1):''):'';
  const fields=[[t('Member','Mwanachama'),p.memberNumber+' · '+p.memberName],[t('Payment','Malipo'),p.category==='weekly_contribution'?t('Savings','Akiba')+'  '+period:p.category.replace(/_/g,' ')],[t('Reference','Kumbukumbu'),p.reference],[t('Provider','Mtandao'),p.provider],[t('Recorded','Tarehe'),formatTimestamp(p.createdAt)],[t('Status','Hali'),p.status==='adjusted'?t('Adjusted','Imerekebishwa'):t('Confirmed','Imethibitishwa')]];
  fields.forEach(([label,value],i)=>{line(label,80,462+i*122,27,'#52685a');line(value,80,513+i*122,39,'#17231c',true)});
  c.fillStyle='#d6cfbd';c.fillRect(80,1180,920,2);line('Tujenge Hub   ·   '+t('Member copy','Nakala ya mwanachama'),80,1244,28,'#165432');
  canvas.toBlob(blob=>{if(blob)download(blob,'Tujenge-'+p.memberNumber+'-'+p.reference+'.png')},'image/png');
 }
 return <button type="button" className="mt-2 text-xs underline text-green-900" onClick={save}>{t('Download receipt','Pakua risiti')}</button>;
}

let promptEvent:any;
window.addEventListener('beforeinstallprompt',(event)=>{event.preventDefault();promptEvent=event;window.dispatchEvent(new Event('install-ready'))});
window.addEventListener('appinstalled',()=>{promptEvent=null;window.dispatchEvent(new Event('install-ready'))});
export function InstallApp(){
 const {t}=useLang();
 const [ready,setReady]=useState(!!promptEvent);
 useEffect(()=>{const update=()=>setReady(!!promptEvent);window.addEventListener('install-ready',update);return ()=>window.removeEventListener('install-ready',update)},[]);
 if(window.matchMedia('(display-mode: standalone)').matches||(navigator as any).standalone)return null;
 return <details className="bg-white rounded-xl border my-4 p-4 text-sm">
 <summary className="cursor-pointer font-semibold text-[#165432]">{t('Install Tujenge Hub','Sakinisha Tujenge Hub')}</summary>
 {ready&&<button className="rounded-lg bg-[#165432] text-white mt-3 p-3" onClick={async()=>{if(promptEvent)await promptEvent.prompt();promptEvent=null;setReady(false)}}>{t('Install','Sakinisha')}</button>}
 <p className="mt-3">Android · {t('Open in Chrome, tap ⋮ and choose Install app or Add to Home screen.','Fungua Chrome, gusa ⋮ kisha Install app au Add to Home screen.')}</p>
 <p className="mt-2">iPhone · {t('Open in Safari, tap Share, then Add to Home Screen.','Fungua Safari, gusa Share kisha Add to Home Screen.')}</p>
 <p className="mt-2">{t('An internet connection is required for the ledger.','Unahitaji intaneti kutumia leja.')}</p></details>;
}

export function FamilyPolls({admin,active}:{admin:boolean;active:boolean}){
 const {t}=useLang();
 const [records,setRecords]=useState(currentRecords);
 useEffect(()=>subscribe(()=>setRecords(currentRecords())),[]);
 const [question,setQuestion]=useState(''),[choices,setChoices]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const polls=Object.entries(records).filter(([k])=>k.startsWith('polls/')).sort((a,b)=>Number(a[1].closed)-Number(b[1].closed)||b[1].created-a[1].created);
 async function send(data:any){
  setBusy(true);setError('');
  try{await api('/api/polls',data);await refresh();if(data.op==='create'){setQuestion('');setChoices('')}}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <details className="bg-white rounded-xl border p-4 mb-4 text-sm">
 <summary className="cursor-pointer font-semibold text-[#165432]">{t('Family polls','Kura za familia')} · {polls.filter(([,p])=>!p.closed).length} {t('open','wazi')}</summary>
 {admin&&<form className="grid gap-3 mt-4" onSubmit={e=>{e.preventDefault();send({op:'create',question,options:choices.split('\n').map(s=>s.trim()).filter(Boolean)})}}>
 <label>{t('Question','Swali')}<input required minLength={3} maxLength={180} className="block w-full border rounded-lg p-3" value={question} onChange={e=>setQuestion(e.target.value)}/></label>
 <label>{t('2–6 choices, one per line','Chaguo 2–6, kila moja kwenye mstari wake')}<textarea required rows={3} maxLength={430} className="block w-full border rounded-lg p-3" value={choices} onChange={e=>setChoices(e.target.value)}/></label>
 <button disabled={busy} className="rounded-lg bg-[#165432] text-white p-3">{t('Create poll','Anzisha kura')}</button></form>}
 {!polls.length&&<p className="mt-3">{t('No polls yet.','Hakuna kura bado.')}</p>}
 {polls.map(([key,p])=>{
  const id=key.slice(6),total=p.counts.reduce((a:number,b:number)=>a+b,0);
  return <article key={id} className="mt-4 pt-3 border-t space-y-2 break-words">
   <h3 className="font-semibold">{p.question}</h3>
   <p>{total} {t('votes','kura')} · {p.closed?t('Closed','Imefungwa'):t('You can change your vote until voting closes.','Unaweza kubadili kura kabla ya kufungwa.')}</p>
   {p.options.map((option:string,i:number)=><button key={i} disabled={busy||!active||p.closed} aria-pressed={p.choice===i} onClick={()=>send({op:'vote',id,choice:i})} className={'block rounded-lg border p-3 text-left w-full '+(p.choice===i?'bg-green-100 border-green-700':'bg-stone-50')}>
    {p.choice===i?'✓ ':''}{option} · {p.counts[i]} ({total?Math.round(p.counts[i]*100/total):0}%)</button>)}
   {admin&&!p.closed&&<button disabled={busy} className="underline text-red-800" onClick={()=>{if(confirm(t('Close voting permanently?','Funga kura kabisa?')))send({op:'close',id})}}>{t('Close poll','Funga kura')}</button>}
  </article>
 })}
 {error&&<p role="alert">{error}</p>}</details>;
}

export function ArchivePanel(){
 const {t}=useLang();const [list,setList]=useState<any[]>([]),[status,setStatus]=useState('');
 async function run(id?:string,save=false){
  setStatus(t('Loading…','Inapakia…'));
  try{
   const data=await api('/api/archive'+(id?'?id='+id:''),save?{}:undefined);
   if(id)download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'Tujenge-backup-'+id+'.json');
   else setList(data.copies);
   setStatus(!id&&!data.copies.length?t('No snapshots yet.','Hakuna nakala bado.'):'');
  }catch(e){setStatus(String(e))}
 }
 return <details className="rounded-xl bg-white border p-4 text-sm" onToggle={e=>{if(e.currentTarget.open)run()}}>
 <summary className="font-semibold cursor-pointer">{t('Independent backups','Nakala huru')}</summary>
 <p className="my-3">{t('Separate Cloudflare database · Latest 30 snapshots. Keep downloads private. Includes member names and financial records. Sign-in credentials are excluded.','Hifadhidata tofauti ya Cloudflare · Nakala 30 za mwisho. Hifadhi kwa faragha. Zina majina na taarifa za fedha bila nywila.')}</p>
 <button className="underline" onClick={()=>run(undefined,true)}>{t('Sync now','Sawazisha sasa')}</button>
 <p role="status">{status}</p>
 {list.map(s=><div className="border-t mt-2 py-2 flex flex-wrap justify-between gap-3" key={s.id}><span>{new Date(s.at).toLocaleString('en-GB',{timeZone:'Africa/Dar_es_Salaam'})} EAT · #{s.revision}</span><button className="underline" onClick={()=>run(s.id)}>{t('Download JSON','Pakua JSON')}</button></div>)}</details>
}
