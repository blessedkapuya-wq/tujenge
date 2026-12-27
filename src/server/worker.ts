import {monthCredit,monthAfter} from '../types/vicoba';
import {createOperations} from './operations';
import {getCurrentWeekWindow,normalizeTzPhone,MOBILE_NETWORKS} from '../types/vicoba';
import {createLedgerDatabase,initializeLedger,type LedgerContext} from './ledger-storage';
interface Env { archive?:any; DB:any; ASSETS:{fetch(request:Request):Promise<Response>} }
const encoder=new TextEncoder();
const ADMIN_EMAIL='blessedkapuya@gmail.com';
const COOKIE='tujenge_session';
const sessionAge=7*24*60*60;
class HttpError extends Error {constructor(public status:number,message:string){super(message);}}
function requireValue(ok:any,message:string,status=400):asserts ok {if(!ok)throw new HttpError(status,message);}
function json(data:any,status=200,headers:any={}){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});}
function hex(data:ArrayBuffer){return Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');}
async function digest(value:string){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));}
function random(){return hex(crypto.getRandomValues(new Uint8Array(32)).buffer);}
async function hash(secret:string,salt=random()){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),'PBKDF2',false,['deriveBits']);return salt+'.'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-256'},key,256));}
async function verify(secret:string,stored:string){const actual=await hash(secret,stored.split('.')[0]);let difference=actual.length^stored.length;for(let i=0;i<actual.length;i++)difference|=actual.charCodeAt(i)^(stored.charCodeAt(i)||0);return difference===0;}
function cookie(token:string,maxAge=sessionAge){return COOKIE+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge;}
function cookieToken(request:Request){return request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}
async function actor(request:Request,env:Env){
 const token=cookieToken(request);if(!/^[a-f0-9]{64}$/.test(token))return null;
 return env.DB.prepare('SELECT u.* FROM tujenge_sessions s JOIN tujenge_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(await digest(token),Date.now()).first();
}
function publicUser(user:any){return user?{uid:user.id,email:user.email||null,displayName:user.display_name||null,phoneNumber:user.phone||null,emailVerified:user.role==='admin',role:user.role}:null;}
async function session(user:any,env:Env){const token=random();await env.DB.prepare('INSERT INTO tujenge_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await digest(token),user.id,Date.now()+sessionAge*1000).run();return json({user:publicUser(user)},200,{'Set-Cookie':cookie(token)});}
async function limit(env:Env,key:string,max:number,seconds:number){
 const window=Math.floor(Date.now()/(seconds*1000));const id=await digest(key+':'+window);
 const row=await env.DB.prepare('INSERT INTO tujenge_auth_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 RETURNING count').bind(id,Date.now()+seconds*2000).first();
 requireValue(row.count<=max,'Too many attempts. Please try again later.',429);
}
async function state(env:Env){const row=await env.DB.prepare('SELECT payload,revision FROM tujenge_app_state WHERE id=1').first();requireValue(row,'The ledger is not initialized.',503);return {records:JSON.parse(row.payload),revision:row.revision};}
const tracked=['totalSavedTsh','totalShares','socialFundTsh','activeLoanBalanceTsh','activeLoanId','totalLoanRepaidTsh','totalFinesTsh','unpaidFineTsh','lastPaymentAt','totalGroupPoolTsh','totalLoanOutTsh'];
function balances(records:any){
 const out:any={};
 for(const [key,value] of Object.entries(records) as any){
  if(/^(members|groups)\/[^/]+$/.test(key))out[key]=Object.fromEntries(tracked.filter(k=>k in value).map(k=>[k,value[k]]));
  if(/^(payments|payment_adjustments|loans|jamii_payouts|weekly_confirmations|_monthly)\//.test(key))out[key]=value;
 }
 return out;
}
function recover(records:any,old:any){
 const current=balances(records);
 for(const key of Object.keys(current)){
  if(/^(members|groups)\//.test(key)){
   if(!old[key]){requireValue(!Object.values(current[key]).some(Boolean),'A newer member has financial activity. Choose a more recent backup.',409);continue;}
   for(const field of tracked)delete records[key][field];
   Object.assign(records[key],old[key]);
  }else delete records[key];
 }
 for(const key of Object.keys(old))if(!/^(members|groups)\//.test(key))records[key]=old[key];
}
function eventDetail(before:any,after:any){
 const changes:string[]=[];
 for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
  if(JSON.stringify(before[k])===JSON.stringify(after[k]))continue;
  if(k.startsWith('members/')){
   for(const f of ['totalSavedTsh','unpaidFineTsh','totalFinesTsh','activeLoanBalanceTsh'])if((before[k]?.[f]||0)!==(after[k]?.[f]||0))changes.push((after[k]?.memberNumber||'')+' '+f+': '+(before[k]?.[f]||0)+' → '+(after[k]?.[f]||0));
   if(before[k]?.uid!==after[k]?.uid)changes.push(after[k]?.memberNumber+' account link');
  }else if(k.startsWith('_invites/'))changes.push('Invitation #'+k.slice(-6));
  else if(!k.startsWith('_')&&!k.includes('/private/')&&!k.startsWith('notifications/'))changes.push(k+' '+(!before[k]?'added':!after[k]?'removed':'updated'));
 }
 return changes.join(' · ').slice(0,650);
}
async function mutate(env:Env,fn:(store:any)=>Promise<any>,actor='System',event='Monthly fine'){
 for(let attempt=0;attempt<5;attempt++){
  const store=await state(env);const prior=structuredClone(store.records);const result=await fn(store);
  if(JSON.stringify(prior)===JSON.stringify(store.records))return result;
  const snapshot=JSON.stringify(balances(prior));
  const changed=snapshot!==JSON.stringify(balances(store.records));
  const [,saved]=await env.DB.batch([
   env.DB.prepare('INSERT INTO savings_history(rev,at,actor,event,detail,snapshot) SELECT revision,?,?,?,?,? FROM tujenge_app_state WHERE id=1 AND revision=?').bind(Date.now(),actor,event,eventDetail(prior,store.records),changed?snapshot:null,store.revision),
   env.DB.prepare('UPDATE tujenge_app_state SET payload=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(store.records),store.revision),
   env.DB.prepare('UPDATE savings_history SET snapshot=NULL WHERE snapshot IS NOT NULL AND rev NOT IN (SELECT rev FROM savings_history WHERE snapshot IS NOT NULL ORDER BY rev DESC LIMIT 30)')
  ]);
  if(saved.meta.changes===1)return result;
 }throw new HttpError(409,'The ledger changed while saving. Please try again.');
}
function rows(records:any,collection:string){return Object.entries(records).filter(([path])=>path.startsWith(collection+'/')&&path.split('/').length===2).map(([path,data]:any)=>({id:path.split('/')[1],...data}));}
function string(value:any,max=4000){requireValue(typeof value==='string'&&value.length<=max,'Invalid text value.');return value.trim();}
function amount(value:any,min=1,max=100000000){requireValue(typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max,'Enter a valid amount.');return value;}
const memberActions=new Set(['fetchMemberPrivatePii','payWithMobileMoney','requestMemberLoan','ensureInitialGroupSeeded','sendMeetingReminderBroadcast']);
const adminActions=new Set(['verifyWeeklyContribution','returnWeeklyContribution','approvePendingLoan','declinePendingLoan','issueMemberLoan','addGroupDocument','deleteGroupDocument','addGroupMeeting','toggleMeetingStatus','applySundayFineToMember','sendSundayRollCallReminder','recordJamiiPayout','adjustOrReversePayment','relinkMemberPhoneAndUid']);
function overdue(records:any,now=Date.now()){
 const due:{member:any,key:string,label:string}[]=[];
 const payments=rows(records,'payments'),pending=rows(records,'weekly_confirmations');
 for(const member of rows(records,'members')){
  if(member.status!=='active')continue;
  for(let month=0;;month++){
   const start=Date.UTC(2027,month,1)-10800000, next=Date.UTC(2027,month+1,1)-10800000;
   if(Date.UTC(2027,month+1,8)-10800000>now)break;
   const label=new Date(start+10800000).toISOString().slice(0,7),key='_monthly/'+member.id+'-'+label;
   if(records[key]||Number(member.joinedAt?.__timestamp||0)>=next)continue;
   const matches=(p:any)=>p.memberId===member.id&&monthCredit(p,start)>0;
   if(pending.some(p=>matches(p)&&p.status==='pending'))continue;
   const paid=payments.filter(p=>matches(p)&&p.monthlySavings&&p.status!=='reversed').reduce((s,p)=>s+monthCredit(p,start),0);
   if(paid<30000)due.push({member,key,label});
  }
 }
 return due;
}
async function settle(env:Env){
 await mutate(env,async store=>{
  for(const {member,key,label} of overdue(store.records)){
   await createOperations(store).applySundayFineToMember({adminUid:'system',member,fineTsh:5000,weekLabel:label,memberCount:rows(store.records,'members').length});
   store.records[key]={fine:5000};
  }
 });
}
async function action(env:Env,user:any,body:any){
 const name=body.action;requireValue(memberActions.has(name)||adminActions.has(name),'Unknown operation.',404);requireValue(user,'Please sign in first.',401);
 requireValue(!['applySundayFineToMember','requestMemberLoan','issueMemberLoan','approvePendingLoan','recordJamiiPayout'].includes(name),'This operation is closed for the savings group.',403);
 requireValue(!adminActions.has(name)||user.role==='admin','Admin permission required.',403);
 requireValue(Array.isArray(body.args)&&body.args.length<=2,'Invalid operation.');
 if(name==='ensureInitialGroupSeeded')return;
 if(name==='sendMeetingReminderBroadcast'&&user.role!=='admin')return;
 return mutate(env,async store=>{
  const operations:any=createOperations(store);const args=structuredClone(body.args);let p=args[0];
  if(p&&typeof p==='object'){p.uid=user.id;p.actorUid=user.id;p.adminUid=user.id;p.senderUid=user.id;p.email=user.email||'';p.adminName=user.display_name||'Sarah Kapuya';p.memberCount=rows(store.records,'members').length;}
  const get=(collection:string,id:any)=>{requireValue(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id),'Invalid record.');const data=store.records[collection+'/'+id];requireValue(data,'Record not found.',404);return {id,...data};};
  if(p?.member){p.member=get('members',p.member.id);requireValue(user.role==='admin'||p.member.uid===user.id,'You can only change your own member record.',403);}
  if(p?.loan)p.loan=get('loans',p.loan.id);
  if(p?.payment)p.payment=get('payments',p.payment.id);
  if(p?.meeting)p.meeting=get('meetings',p.meeting.id);
  if(name==='fetchMemberPrivatePii'){const member=get('members',p);requireValue(user.role==='admin'||member.uid===user.id,'Private record access denied.',403);}
  if(name==='joinVicobaGroup'){
   requireValue(p&&typeof p==='object','Invalid membership details.');
   for(const key of ['fullName','nextOfKinName','nextOfKinPhone','mtaaHouseNumber'])requireValue(string(p[key],140).length>=2,'Complete the membership form.');
   p.phone=user.phone||normalizeTzPhone(string(p.phone,24));
   requireValue(MOBILE_NETWORKS.some(n=>n.id===p.preferredNetwork),'Choose a supported mobile network.');
   amount(p.startingCommitmentShares,0,1000);
   if(p.nationalId!==undefined)string(p.nationalId,40);
  }
  if(['payWithMobileMoney','recordJamiiPayout'].includes(name))amount(p.amountTsh,1000);
  if(name==='payWithMobileMoney'){
requireValue(['weekly_contribution','loan_repayment','fine'].includes(p.category),'Invalid payment category.');
   requireValue(MOBILE_NETWORKS.some(n=>n.id===p.provider),'Choose a supported mobile network.');
   requireValue(/^[a-zA-Z0-9_-]{5,40}$/.test(p.reference),'Enter a valid transaction reference.');
   string(p.phone,24);amount(p.sharesCount,0,10000);
   const reference=p.reference.trim().toUpperCase();
   const pendingPath='weekly_confirmations/ref-'+reference;
   const existing=store.records[pendingPath];
   requireValue(!existing||(p.category==='weekly_contribution'&&existing.status==='returned'&&existing.memberId===p.member?.id),'This transaction reference is already awaiting review.');
   if(p.category==='weekly_contribution'){
requireValue(p.member?.status==='active','An active membership is required.');
 requireValue(Date.now()>=Date.UTC(2027,0,1)-10800000,'Monthly savings open on 1 January 2027.');
 const period=getCurrentWeekWindow();
 const month=p.savingsMonth??period.startMs;
 const count=amount(p.savingsMonths??1,1,12);
 requireValue(Array.from({length:12},(_,i)=>monthAfter(period.startMs,i)).includes(month),'Choose an available start month.');
 requireValue(p.amountTsh>=30000*count,'Each selected month requires at least TSh 30,000.');
 if(count>1){
  const deposits=[...rows(store.records,'payments'),...rows(store.records,'weekly_confirmations')];
  for(let i=0;i<count;i++){
   const start=monthAfter(existing?.contributionWeekStartMs??month,i);
   requireValue(!deposits.some(d=>d.memberId===p.member.id&&d.status!=='returned'&&d.monthlySavings&&monthCredit(d,start)>0),'A selected month already has a payment. Choose another range or use one month for extra savings.');
  }
 }
    requireValue(p.weeklySplitMode===undefined||['extra_to_hisa','multi_week'].includes(p.weeklySplitMode),'Invalid contribution split.');
    requireValue(!store.records['payments/ref-'+reference],'This transaction reference was already recorded.');
    store.records[pendingPath]={
     memberId:p.member.id, memberNumber:p.member.memberNumber, memberName:p.member.fullName,
     amountTsh:p.amountTsh, provider:p.provider, reference, weeklySplitMode:p.weeklySplitMode||'extra_to_hisa',
status:'pending', savingsMonths:count, monthlySavings:existing?!!existing.monthlySavings:true, contributionWeekStartMs:existing?.contributionWeekStartMs??month
    };
    return {pending:true,reference};
   }
  }
  if(name==='returnWeeklyContribution'){
   const pending=get('weekly_confirmations',p?.id);
   requireValue(pending.status!=='returned','This payment was already returned.',409);
   const reason=string(p.reason,240).trim();
   requireValue(reason.length>=3,'Enter a reason for the correction.');
   store.records['weekly_confirmations/'+pending.id]={...pending,status:'returned',reason};
   return {reference:pending.reference};
  }
  if(name==='verifyWeeklyContribution'){
   const pending=get('weekly_confirmations',p);
   requireValue(pending.status!=='returned','Wait for the corrected submission before verifying.',409);
   const member=get('members',pending.memberId);
   const result=await operations.payWithMobileMoney({
    actorUid:member.uid, member, category:'weekly_contribution', sharesCount:0,
    amountTsh:pending.amountTsh, provider:pending.provider, phone:'',
reference:pending.reference, weeklySplitMode:pending.weeklySplitMode,monthlySavings:!!pending.monthlySavings
   });
   const payment=store.records['payments/ref-'+pending.reference];
payment.verifiedBy=user.id;payment.savingsMonths=pending.savingsMonths??1;payment.monthlySavings=!!pending.monthlySavings;
   payment.contributionWeekStartMs=pending.contributionWeekStartMs??getCurrentWeekWindow().startMs;
   delete store.records['weekly_confirmations/'+pending.id];
   return result;
  }
  if(['requestMemberLoan','issueMemberLoan'].includes(name)){amount(p.principalTsh,10000);amount(p.durationMonths,1,6);requireValue(string(p.purpose,120).length>=2,'Enter the loan purpose.');}
  if(name==='applySundayFineToMember'){amount(p.fineTsh,1000);string(p.weekLabel,80);}
  if(name==='adjustOrReversePayment'){requireValue(['adjusted','reversed'].includes(p.action),'Invalid adjustment.');if(p.action==='adjusted')amount(p.newAmountTsh,1000);requireValue(string(p.reason,200).length>=3,'Enter the reason.');}
  if(name==='toggleMeetingStatus'){args[0]=get('meetings',p.id);}
  if(name==='declinePendingLoan')get('loans',p);
  if(name==='deleteGroupDocument')get('documents',p);
  if(name==='addGroupDocument'){requireValue(string(p.title,120).length>=2&&string(p.content,4000).length>=5,'Document title and content are required.');requireValue(['Policy','Constitution','Meeting Minutes','Financial Form','Notice'].includes(p.category),'Invalid document category.');requireValue(['public','members'].includes(p.visibility),'Invalid visibility.');if(p.externalUrl){const u=new URL(p.externalUrl);requireValue(['https:','http:'].includes(u.protocol),'Use a web link.');}}
  if(name==='addGroupMeeting'){for(const key of ['title','quarterLabel','meetingDate','meetingTime','location','agenda'])string(p[key],500);requireValue(/^\d{4}-\d{2}-\d{2}$/.test(p.meetingDate),'Invalid meeting date.');}
  if(name==='recordJamiiPayout'){requireValue(['Illness','Bereavement','Family Emergency','Maternity','Other'].includes(p.reason),'Invalid payout reason.');string(p.notes,240);requireValue(/^\d{4}-\d{2}-\d{2}$/.test(p.payoutDate),'Invalid payout date.');}
  if(name==='relinkMemberPhoneAndUid'){
   const m=get('members',p.memberId);
   if(p.newUid){const linked=await env.DB.prepare('SELECT id,phone FROM tujenge_users WHERE id=?').bind(p.newUid).first();requireValue(linked,'Create the member account before linking it.');p.newPhone=linked.phone||p.newPhone;}
   if(p.newPhone){p.newPhone=normalizeTzPhone(p.newPhone);requireValue(/^\+255[67]\d{8}$/.test(p.newPhone),'Enter a valid Tanzanian number.');const linked=await env.DB.prepare('SELECT id FROM tujenge_users WHERE phone=?').bind(p.newPhone).first();requireValue(linked,'Create an account with this number first, then link it.');p.newUid=linked.id;}
   requireValue(!rows(store.records,'members').some((other:any)=>other.uid===p.newUid&&other.id!==m.id),'That account is already linked to another member.');
  }
  return operations[name](...args);
 },user.id,name);
}
async function scheduler(env:Env,user:any,pathname:string,body:any){
 requireValue(user?.role==='admin','Admin permission required.',403);
 return mutate(env,async store=>{
  const config=store.records['_system/scheduler']||{enabled:true,sundayHourEat:8,sundayMinuteEat:0,eveningRollCallHourEat:19,nextMeetingTitle:'Quarterly Meeting',nextMeetingDate:'2026-11-29',pendingMemberNumbers:[],pendingCount:0};
  const history=store.records['_system/history']||[];
  if(pathname.endsWith('/config')){for(const key of ['enabled','sundayHourEat','sundayMinuteEat','eveningRollCallHourEat','nextMeetingTitle','nextMeetingDate','pendingMemberNumbers'])if(body[key]!==undefined)config[key]=body[key];requireValue(typeof config.enabled==='boolean'&&Number.isInteger(config.sundayHourEat)&&config.sundayHourEat>=0&&config.sundayHourEat<24,'Invalid reminder schedule.');config.pendingCount=config.pendingMemberNumbers.length;store.records['_system/scheduler']=config;}
  const now=new Date();const eat=new Date(now.getTime()+10800000);const label=eat.toISOString().slice(0,16).replace('T',' ')+' EAT';
const messages={en:'Save TSh 30,000 by the 7th of the following month. Late fine TSh 5,000.',sw:'Weka akiba ya TSh 30,000 ifikapo tarehe 7 ya mwezi unaofuata. Faini TSh 5,000.'};
  let entry:any=null;
  if(pathname.endsWith('/run-now')){
   requireValue(['sunday_morning','sunday_rollcall','quarterly_meeting'].includes(body.type),'Invalid reminder type.');
   if(body.type==='quarterly_meeting'){messages.en='Meeting reminder: '+config.nextMeetingTitle+' on '+config.nextMeetingDate;messages.sw='Ukumbusho wa mkutano: '+config.nextMeetingTitle+' tarehe '+config.nextMeetingDate;}
   entry={id:crypto.randomUUID(),type:body.type,triggeredAtIso:now.toISOString(),eatTimeLabel:label,summary:messages.en,webhookStatus:'not_configured'};history.unshift(entry);store.records['_system/history']=history.slice(0,50);
   store.records['notifications/'+entry.id]={senderUid:user.id,eventType:'meeting_reminder',title:'Tujenge Hub Reminder',message:messages.en,recipientCount:rows(store.records,'members').length,createdAt:{__timestamp:Date.now()}};
  }
  return {eatNow:{dateStr:eat.toISOString().slice(0,10),weekday:new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'Africa/Dar_es_Salaam'}).format(now),hour:eat.getUTCHours(),minute:eat.getUTCMinutes(),label},config,history,webhookConfigured:false,previewMessages:messages,messages,entry};
 },user.id,'Reminder settings');
}
async function familyPoll(env:Env,user:any,body:any){
 requireValue(user,'Sign in first.',401);
 return mutate(env,async store=>{
  const key='polls/'+(body.op==='create'?crypto.randomUUID():string(body.id,60));
  if(body.op==='create'){
   requireValue(user.role==='admin','Admin only.',403);
   const question=string(body.question,180);
   requireValue(question.length>=3&&Array.isArray(body.options)&&body.options.length>=2&&body.options.length<=6,'Enter a question and 2–6 choices.');
   const options=body.options.map((s:any)=>string(s,70));
   requireValue(options.every(Boolean)&&new Set(options.map((s:string)=>s.toLowerCase())).size===options.length,'Use distinct choices.');
   store.records[key]={question,options,created:Date.now(),votes:{},closed:false};return;
  }
  const poll=store.records[key];
  requireValue(poll&&!poll.closed,'Poll is closed or unavailable.',409);
  if(body.op==='close'){
   requireValue(user.role==='admin','Admin only.',403);
   poll.closed=true;return;
  }
  const member=rows(store.records,'members').find(m=>m.uid===user.id&&m.status==='active');
  requireValue(member&&body.op==='vote','Active membership required.',403);
  poll.votes[member.id]=amount(body.choice,0,poll.options.length-1);
 },user.id,'Poll '+String(body.op).slice(0,10));
}
function pollSummary(p:any,member:any){
 const counts=p.options.map(()=>0);
 for(const i of Object.values(p.votes) as number[])counts[i]++;
 return {question:p.question,options:p.options,created:p.created,closed:p.closed,counts,choice:member?p.votes[member.id]:undefined};
}

const application = {
 async fetch(request:Request,env:Env):Promise<Response>{
  const url=new URL(request.url);if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
  try{
   requireValue(env.DB,'Storage is temporarily unavailable.',503);
   const write=request.method!=='GET'&&request.method!=='HEAD';
   if(write){requireValue(request.method==='POST','Method not allowed.',405);requireValue(request.headers.get('Origin')===url.origin,'Request origin rejected.',403);requireValue(request.headers.get('Content-Type')?.startsWith('application/json'),'JSON is required.',415);}
   let body:any={};if(write){const raw=await request.text();requireValue(raw.length<32768,'Request is too large.',413);try{body=JSON.parse(raw);}catch{throw new HttpError(400,'Invalid request.');}}
   const user=await actor(request,env);
   if(url.pathname==='/api/polls'&&write){await familyPoll(env,user,body);return json({ok:true})}
   if(url.pathname==='/api/archive'){
    requireValue(user?.role==='admin','Admin only.',403);
    requireValue(env.archive,'Archive unavailable.',503);
    if(write)await env.archive.save(true);
    const id=url.searchParams.get('id');
    if(id)requireValue(/^[0-9a-f-]{36}$/.test(id),'Invalid snapshot.');
    return env.archive.read(id);
   }
   if(url.pathname==='/api/whatsapp'&&write){
    requireValue(user?.role==='member'&&typeof body.enabled==='boolean','Member consent required.',403);
    await mutate(env,async store=>{
     const member=rows(store.records,'members').find(m=>m.uid===user.id);
     requireValue(member,'Membership required.',403);
     store.records['_consent/'+member.id]={enabled:body.enabled,uid:user.id,at:Date.now()};
    },user.id,'WhatsApp preferences');
    return json({ok:true});
   }
   if(url.pathname==='/api/history'){
    requireValue(user?.role==='admin','Admin permission required.',403);
    if(write){
     const rev=amount(body.rev,0),expected=amount(body.expected,0);
     const saved=await env.DB.prepare('SELECT snapshot FROM savings_history WHERE rev=?').bind(rev).first();
     requireValue(saved?.snapshot,'Backup unavailable.',404);
     await mutate(env,async store=>{
      requireValue(store.revision===expected,'Records changed. Reload history before restoring.',409);
      recover(store.records,JSON.parse(saved.snapshot));
     },user.id,'Restore before #'+rev);
     return json({ok:true});
    }
    const query=await env.DB.prepare("SELECT revision,(SELECT json_group_array(json_object('rev',rev,'at',at,'actor',actor,'event',event,'detail',detail,'backup',available)) FROM (SELECT rev,at,actor,event,detail,snapshot IS NOT NULL AS available FROM savings_history WHERE snapshot IS NOT NULL OR rev IN (SELECT rev FROM savings_history ORDER BY rev DESC LIMIT 100) ORDER BY rev DESC)) AS log FROM tujenge_app_state WHERE id=1").first();
    return json({revision:query.revision,log:JSON.parse(query.log)});
   }
   if(url.pathname==='/api/invite'&&write){
    requireValue(user?.role==='admin','Admin permission required.',403);
    if(body.revoke){
     const inviteId=string(body.revoke,64);
     await mutate(env,async store=>{
      const key='_invites/'+inviteId;
      requireValue(store.records[key]?.active,'Invitation already used or revoked.',409);
      delete store.records[key];
     },user.id,'Revoke invitation');
     return json({revoked:true});
    }
    const token=random(),key='_invites/'+await digest(token);
    const group=body.kind==='group';
    const cap=group?(body.limit==null?null:amount(body.limit,2,10000)):1;
    await mutate(env,async store=>{store.records[key]={active:true,created:Date.now(),group,cap,used:0};},user.id,group?'Create group invitation':'Create invitation');
    return json({token,id:key.slice(9)});
   }
   if(url.pathname==='/api/health')return json({ok:true,auth:'cloudflare-session',database:'sqlite'});
   if(url.pathname==='/api/workspace'&&!write){
let store=await state(env);if(user&&overdue(store.records).length){await settle(env);store=await state(env);}
    const members=rows(store.records,'members');
    const canViewLedger=Boolean(user&&(user.role==='admin'||members.some((m:any)=>m.uid===user.id)));
    const memberCount=members.filter((m:any)=>m.status==='active').length;
    const visible:any={};
    const publicGroupFields=['name','currency','sharePriceTsh','socialFundTsh','sundayFineTsh','meetingIntervalMonths','loanMultiplier','interestRatePct','nextMemberSeq'];
    for(const [path,data] of Object.entries(store.records) as any){
     const parts=path.split('/');
     if(parts.length!==2)continue;
     const [collection]=parts;
 if(collection==='documents'&&data.category==='Policy'&&/loan|mkopo|mikopo|weekly|wiki|sunday|jumapili|hisa|jamii/i.test(data.title))continue;
     if(collection==='polls'&&canViewLedger)visible[path]=pollSummary(data,members.find(m=>m.uid===user.id));
     if(collection==='_consent'&&user&&data.uid===store.records['members/'+parts[1]]?.uid&&(user.role==='admin'||user.id===data.uid))visible[path]=data;
     if(collection==='_invites'&&user?.role==='admin'&&data.active)visible[path]={created:data.created||0,group:!!data.group,cap:data.group?data.cap:1,used:data.used||0};
     if(collection==='groups'){
      const group=canViewLedger?data:Object.fromEntries(publicGroupFields.map(field=>[field,data[field]]));
visible[path]={...group,memberCount,name:'Tujenge Hub',sharePriceTsh:30000,socialFundTsh:0,sundayFineTsh:5000};
     }else if(collection==='weekly_confirmations'){
      if(user&&(user.role==='admin'||store.records['members/'+data.memberId]?.uid===user.id))visible[path]=data;
     }else if(collection==='documents'&&data.visibility==='public'||canViewLedger&&['documents','members','payments','loans','notifications','meetings','jamii_payouts'].includes(collection)||user?.role==='admin'&&collection==='payment_adjustments'){
      visible[path]=data;
     }
    }
    if(user?.role==='admin')visible['admins/'+user.id]={role:'admin'};return json({user:publicUser(user),records:visible});
   }
   if(url.pathname==='/api/auth/logout'&&write){if(cookieToken(request))await env.DB.prepare('DELETE FROM tujenge_sessions WHERE token_hash=?').bind(await digest(cookieToken(request))).run();return json({ok:true},200,{'Set-Cookie':cookie('',0)});}
   if(['/api/auth/login','/api/auth/register','/api/auth/admin'].includes(url.pathname)&&write){
    const ip=request.headers.get('CF-Connecting-IP')||'local';await limit(env,'ip:'+ip,30,900);
    const phone=normalizeTzPhone(String(body.phone||''));const admin=url.pathname.endsWith('/admin');const identity=admin?String(body.email||'').toLowerCase().trim():phone;
    requireValue(admin||/^\+255[67]\d{8}$/.test(phone),'Enter a valid Tanzanian mobile number.');const pin=String(body.pin||'');requireValue(admin?pin.length>=12&&pin.length<=128:/^\d{6}$/.test(pin),admin?'Enter your admin password.':'Enter a 6-digit PIN.');
    await limit(env,'identity:'+identity,5,900);
    if(url.pathname.endsWith('/register')){
     requireValue(!user,'Sign out before creating another account.',409);
     const existing=await env.DB.prepare('SELECT id FROM tujenge_users WHERE phone=?').bind(phone).first();requireValue(!existing,'This number already has an account. Please sign in.',409);
     const name=string(body.fullName,80).trim();
     requireValue(name.length>=2,'Enter your full name.');
     const key='_invites/'+await digest(string(body.invite,64));
     const id=crypto.randomUUID(), secret=await hash(pin);
     for(let attempt=0;attempt<5;attempt++){
      const store=await state(env);
      requireValue(store.records[key]?.active===true,'This invitation is invalid or already used. Ask the admin for a new link.',403);
      const invitation=store.records[key];
      if(invitation.group){
       invitation.used=(invitation.used||0)+1;
       if(invitation.cap!=null&&invitation.used>=invitation.cap)delete store.records[key];
      }else delete store.records[key];
      await createOperations(store).joinVicobaGroup({uid:id,fullName:name,phone,email:'',preferredNetwork:'' as any,nextOfKinName:'',nextOfKinPhone:'',mtaaHouseNumber:'',startingCommitmentShares:0});
      // Both statements run in one SQLite transaction. A stale revision writes neither.
      const result=await env.DB.batch([
       env.DB.prepare('INSERT INTO savings_history(rev,at,actor,event,detail) SELECT revision,?,?,?,? FROM tujenge_app_state WHERE id=1 AND revision=?').bind(Date.now(),id,'Member joined',store.records['members/mem-'+id].memberNumber,store.revision),
       env.DB.prepare("INSERT INTO tujenge_users(id,phone,email,role,display_name,secret_hash) SELECT ?,?,NULL,'member',?,? FROM tujenge_app_state WHERE id=1 AND revision=?").bind(id,phone,name,secret,store.revision),
       env.DB.prepare('UPDATE tujenge_app_state SET payload=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(store.records),store.revision)
      ]);
      if(result[2].meta.changes===1)return session({id,phone,display_name:name,role:'member'},env);
     }
     throw new HttpError(409,'Please try again.');
    }
    const account=await env.DB.prepare(admin?'SELECT * FROM tujenge_users WHERE email=? AND role=\'admin\'':'SELECT * FROM tujenge_users WHERE phone=? AND role=\'member\'').bind(identity).first();
    const valid=await verify(pin,account?.secret_hash||('0'.repeat(64)+'.'+'0'.repeat(64)));
    requireValue(account&&valid,'Incorrect sign-in details.',401);return session(account,env);
   }

   if(url.pathname==='/api/auth/change'&&write){
    requireValue(user,'Please sign in first.',401);await limit(env,'change:'+user.id,5,900);
    const current=String(body.current||'');const next=String(body.next||'');
    requireValue(await verify(current,user.secret_hash),'Current credential is incorrect.',401);
    requireValue(user.role==='admin'?next.length>=12&&next.length<=128:/^\d{6}$/.test(next),user.role==='admin'?'Use a password of 12 to 128 characters.':'Use a 6-digit PIN.');
    await env.DB.batch([env.DB.prepare('UPDATE tujenge_users SET secret_hash=? WHERE id=?').bind(await hash(next),user.id),env.DB.prepare('DELETE FROM tujenge_sessions WHERE user_id=?').bind(user.id)]);
    return session(user,env);
   }
   if(url.pathname==='/api/auth/reset-member'&&write){
    requireValue(user?.role==='admin','Admin permission required.',403);await limit(env,'reset:'+user.id,10,900);
    const phone=normalizeTzPhone(String(body.phone||''));const pin=String(body.pin||'');requireValue(/^\d{6}$/.test(pin),'Use a 6-digit PIN.');
    const target=await env.DB.prepare("SELECT id FROM tujenge_users WHERE phone=? AND role='member'").bind(phone).first();requireValue(target,'Member account not found.',404);
    await env.DB.batch([env.DB.prepare("INSERT INTO savings_history(rev,at,actor,event,detail) SELECT revision,?,?,?,? FROM tujenge_app_state WHERE id=1").bind(Date.now(),user.id,'Reset member PIN',target.id),env.DB.prepare('UPDATE tujenge_app_state SET revision=revision+1 WHERE id=1'),env.DB.prepare('UPDATE tujenge_users SET secret_hash=? WHERE id=?').bind(await hash(pin),target.id),env.DB.prepare('DELETE FROM tujenge_sessions WHERE user_id=?').bind(target.id)]);
    return json({ok:true});
   }
   if(url.pathname==='/api/action'&&write){const result=await action(env,user,body);if(body.action==='joinVicobaGroup'&&user)await env.DB.prepare('UPDATE tujenge_users SET display_name=? WHERE id=?').bind(String(body.args[0].fullName).trim().slice(0,80),user.id).run();return json({result:result??null});}
   if(url.pathname.startsWith('/api/scheduler/'))return json(await scheduler(env,user,url.pathname,body));
   return json({error:'Endpoint not found.'},404);
  }catch(e){if(e instanceof HttpError)return json({error:e.message},e.status);if(e instanceof Error&&e.message.includes('UNIQUE constraint'))return json({error:'This account already exists.'},409);return json({error:e instanceof Error?e.message:'Unable to complete your request.'},400);}
 }
};

type WorkerEnvironment = Omit<Env, 'DB'> & {
  DB?: Env['DB'];
  LEDGER?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
  ARCHIVE?:any;
  TUJENGE_ADMIN_PASSWORD?: string;
};

// Only reachable over the internal ARCHIVE binding. Never forward public requests here.
export class TujengeArchive {
 constructor(private ctx:any){}
 async fetch(request:Request){
  const url=new URL(request.url),db=this.ctx.storage;
  if(request.method==='POST'){
   const copy:any=await request.json();
   await db.transaction(async(tx:any)=>{
    const list=await tx.get('index')||[];
    if(list[0]?.source===copy.source&&list[0]?.revision>=copy.revision)return;
    const id=crypto.randomUUID();
    await tx.put('snapshot:'+id,copy);
    list.unshift({id,at:copy.at,revision:copy.revision,source:copy.source,members:copy.members.length});
    for(const item of list.splice(30))await tx.delete('snapshot:'+item.id);
    await tx.put('index',list);
   });
   return json({ok:true});
  }
  const id=url.searchParams.get('id');
  if(!id)return json({copies:await db.get('index')||[]});
  const copy=await db.get('snapshot:'+id);
  return copy?json(copy):json({error:'Snapshot unavailable'},404);
 }
}
export class TujengeLedger {
  private archiveBinding:any;
  private savedRevision=-1;
  private source='';
  private async save(force=false){
   if(!this.archiveBinding)return;
   if(!force&&this.savedRevision>=0&&this.database.prepare('SELECT revision FROM tujenge_app_state WHERE id=1').first()?.revision===this.savedRevision)return;
   const store=await state({DB:this.database,ASSETS:this.assets});
   if(!force&&this.savedRevision>=store.revision)return;
   const members=rows(store.records,'members').map(m=>({id:m.id,memberNumber:m.memberNumber,fullName:m.fullName,status:m.status,joinedAt:m.joinedAt}));
   if(!members.length)return;
   const financial=balances(store.records);
   const copy={version:1,source:this.source,at:Date.now(),revision:store.revision,members,financial};
   const response=await this.archiveBinding.fetch('https://archive.internal/',{method:'POST',body:JSON.stringify(copy)});
   if(!response.ok)throw Error('Snapshot failed');
   this.savedRevision=Math.max(this.savedRevision,store.revision);
  }
  private readonly ready: Promise<void>;
  private readonly database;
  private readonly assets;

  constructor(context: LedgerContext, env: WorkerEnvironment) {
    if(env.ARCHIVE)this.archiveBinding=env.ARCHIVE.get(env.ARCHIVE.idFromName('family-savings-v1'));
    this.database = createLedgerDatabase(context.storage);
    this.assets = env.ASSETS;
    this.ready = context.blockConcurrencyWhile(async () => {
      initializeLedger(context.storage);
      const storage=context.storage as any;
      this.source=await storage.get('backup-source')||crypto.randomUUID();
      await storage.put('backup-source',this.source);
      const password = env.TUJENGE_ADMIN_PASSWORD;
      if (password && password.length >= 12 && password.length <= 128) {
        const existing = await this.database.prepare('SELECT id FROM tujenge_users WHERE role=?')
          .bind('admin').first();
        if (!existing) {
          await this.database.prepare('INSERT INTO tujenge_users(id,email,role,display_name,secret_hash) VALUES(?,?,?,?,?)')
            .bind('admin-owner', ADMIN_EMAIL, 'admin', 'Tujenge Administrator', await hash(password)).run();
        }
      }
    });
  }

  async fetch(request: Request) {
    await this.ready;
    const archive=this.archiveBinding?{save:(force:boolean)=>this.save(force),read:(id:string|null)=>this.archiveBinding.fetch('https://archive.internal/'+(id?'?id='+id:''))}:undefined;
    const response=await application.fetch(request,{DB:this.database,ASSETS:this.assets,archive});
    if(response.ok&&((request.method==='POST'&&['/api/action','/api/history','/api/auth/register'].includes(new URL(request.url).pathname))||new URL(request.url).pathname==='/api/workspace')){
     try{await this.save()}catch{this.savedRevision=-1;console.error('Archive write failed. Will retry.')}
    }
    return response;
  }
}

export default {
  fetch(request: Request, env: WorkerEnvironment) {
    if (new URL(request.url).pathname.startsWith('/api/') && env.LEDGER) {
      return env.LEDGER.get(env.LEDGER.idFromName('tujenge-main')).fetch(request);
    }
    return application.fetch(request, { DB: env.DB, ASSETS: env.ASSETS });
  },
};
