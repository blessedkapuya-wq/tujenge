import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import worker, {TujengeLedger} from './dist-worker/index.mjs';
import {createOperations} from './dist-worker/operations.mjs';
import {webcrypto} from 'node:crypto';
const origin='https://tujenge.example';
const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
const records={};await createOperations({records}).ensureInitialGroupSeeded({uid:'admin-owner',email:'blessedkapuya@gmail.com',displayName:'Sarah Kapuya'});
db.prepare('INSERT INTO tujenge_app_state(id,payload,revision) VALUES(1,?,0)').run(JSON.stringify(records));
function statement(sql,params=[]){return {bind(...values){return statement(sql,values);},async first(){return db.prepare(sql).get(...params)||null;},async run(){const result=db.prepare(sql).run(...params);return {success:true,meta:{changes:Number(result.changes)}};}};}
const adapter={prepare:statement,async batch(statements){db.exec('BEGIN');try{const values=[];for(const s of statements)values.push(await s.run());db.exec('COMMIT');return values;}catch(e){db.exec('ROLLBACK');throw e;}}};
const env={DB:adapter,ASSETS:{fetch:async()=>new Response('page')}};
const req=(path,body,cookie='',extra={})=>worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...extra},body:body===undefined?undefined:JSON.stringify(body)}),env);
const act=(action,args,cookie)=>req('/api/action',{action,args},cookie);
const clean = new DatabaseSync(':memory:');
const ledgerContext = {
 storage: {
  sql: {exec(query,...values){
   const statement=clean.prepare(query);
   const rows=statement.columns().length?statement.all(...values):null;
   const changes=rows?0:Number(statement.run(...values).changes);
   return {toArray:()=>rows??[],rowsWritten:changes};
  }},
  transactionSync(callback){
   clean.exec('BEGIN');
   try{const result=callback();clean.exec('COMMIT');return result;}
   catch(error){clean.exec('ROLLBACK');throw error;}
  }
 },
 blockConcurrencyWhile: callback=>callback(),
};
const cleanEnv={...env,TUJENGE_ADMIN_PASSWORD:'Isolated-test-admin-47'};
let ledger=new TujengeLedger(ledgerContext,cleanEnv);
const throughWorker=(path,body,cookie='')=>worker.fetch(new Request(origin+path,{
 method:body===undefined?'GET':'POST',
 headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},
 body:body===undefined?undefined:JSON.stringify(body),
}),{ASSETS:env.ASSETS,LEDGER:{idFromName:name=>{assert.equal(name,'tujenge-main');return name;},get:()=>ledger}});
const cleanPublic=await (await throughWorker('/api/workspace')).json();
assert.equal(cleanPublic.records['groups/tujenge-main'].memberCount,0);
assert.equal(cleanPublic.records['groups/tujenge-main'].nextMemberSeq,1);
assert.equal(Object.keys(cleanPublic.records).length,1);
const cleanAdmin=await throughWorker('/api/auth/admin',{email:'blessedkapuya@gmail.com',pin:cleanEnv.TUJENGE_ADMIN_PASSWORD});
assert.equal(cleanAdmin.status,200);
const cleanCookie=cleanAdmin.headers.get('Set-Cookie').split(';')[0];
ledger=new TujengeLedger(ledgerContext,{...cleanEnv,TUJENGE_ADMIN_PASSWORD:'Unused-rotation-test-48'});
assert.equal((await (await throughWorker('/api/workspace',undefined,cleanCookie)).json()).user.role,'admin');
assert.equal((await throughWorker('/api/auth/admin',{email:'blessedkapuya@gmail.com',pin:cleanEnv.TUJENGE_ADMIN_PASSWORD})).status,200);
console.log('PASS: dedicated SQLite ledger initializes without demo data and persists administrator credentials across restarts.');
let r=await req('/api/workspace');let data=await r.json();
assert.equal(data.user,null);assert.equal(Object.keys(data.records).some(k=>k.startsWith('payments/')),false);
assert.equal((await act('deleteGroupDocument',['seed-doc-loan-policy'],'')).status,401);
assert.equal((await req('/api/auth/register',{phone:'0754000101',pin:'846209'},'',{Origin:'https://other.example'})).status,403);
r=await req('/api/auth/register',{phone:'0754000101',pin:'846209'});assert.equal(r.status,200);
const c1=r.headers.get('Set-Cookie').split(';')[0];assert.match(r.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
const u1=(await r.json()).user;assert.equal(u1.role,'member');
const join={fullName:'Test Member One',phone:'0754000101',preferredNetwork:'M-Pesa',nextOfKinName:'Test Kin',nextOfKinPhone:'0754000999',mtaaHouseNumber:'Test Street 1',nationalId:'test-identity',startingCommitmentShares:1};
r=await act('joinVicobaGroup',[join],c1);assert.equal(r.status,200);const m1=(await r.json()).result.memberId;
r=await req('/api/auth/register',{phone:'0754000102',pin:'718402'});assert.equal(r.status,200);const c2=r.headers.get('Set-Cookie').split(';')[0];
r=await act('joinVicobaGroup',[{...join,fullName:'Test Member Two',phone:'0754000102'}],c2);assert.equal(r.status,200);const m2=(await r.json()).result.memberId;
assert.equal((await act('fetchMemberPrivatePii',[m1],c2)).status,403);
assert.equal((await act('fetchMemberPrivatePii',[m1],c1)).status,200);
assert.equal((await act('deleteGroupDocument',['seed-doc-loan-policy'],c1)).status,403);
assert.equal((await act('payWithMobileMoney',[{member:{id:m2},category:'shares',sharesCount:1,amountTsh:10000,provider:'M-Pesa',phone:'0754000101',reference:'TEST10001'}],c1)).status,403);
r=await act('payWithMobileMoney',[{member:{id:m1,totalSavedTsh:99999999},category:'shares',sharesCount:1,amountTsh:10000,provider:'M-Pesa',phone:'0754000101',reference:'TEST10001'}],c1);assert.equal(r.status,200);
r=await req('/api/workspace',undefined,c1);data=await r.json();assert.equal(data.records['members/'+m1].totalSavedTsh,10000);assert.equal(Object.keys(data.records).some(k=>k.endsWith('/private/pii')),false);
assert.equal((await act('payWithMobileMoney',[{member:{id:m1},category:'shares',sharesCount:1,amountTsh:10000,provider:'M-Pesa',phone:'0754000101',reference:'TEST10001'}],c1)).status,400);
r=await req('/api/auth/logout',{},c1);assert.equal(r.status,200);assert.equal((await (await req('/api/workspace',undefined,c1)).json()).user,null);
r=await req('/api/auth/login',{phone:'0754000101',pin:'846209'});assert.equal(r.status,200);const c3=r.headers.get('Set-Cookie').split(';')[0];assert.equal((await (await req('/api/workspace',undefined,c3)).json()).records['members/'+m1].totalSavedTsh,10000);
for(let i=0;i<6;i++)r=await req('/api/auth/login',{phone:'0754000103',pin:'000000'});
assert.equal(r.status,429);
assert.equal((await (await req('/api/workspace',undefined,'tujenge_session='+'a'.repeat(64))).json()).user,null);
assert.equal((await req('/api/scheduler/status',undefined,c3)).status,403);
console.log('PASS: registration, sign-in, persistent ledger, member isolation, admin permissions, private data, duplicate payment rejection, logout revocation, origin checks, and rate limiting.');

const adminPassword='Local-test-admin-password-47';
const salt='a'.repeat(64);
const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(adminPassword),'PBKDF2',false,['deriveBits']);
const hh=Buffer.from(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256)).toString('hex');
db.prepare('INSERT INTO tujenge_users(id,phone,email,role,display_name,secret_hash) VALUES(?,NULL,?,?,?,?)').run('admin-owner','blessedkapuya@gmail.com','admin','Sarah Kapuya',salt+'.'+hh);
r=await req('/api/auth/admin',{email:'blessedkapuya@gmail.com',pin:adminPassword});assert.equal(r.status,200);let adminCookie=r.headers.get('Set-Cookie').split(';')[0];
const weekly={member:{id:m1},category:'weekly_contribution',sharesCount:1,amountTsh:12000,provider:'M-Pesa',phone:'0754000101',reference:'SUNDAY10001'};
const pendingPath='weekly_confirmations/ref-SUNDAY10001';
const paymentPath='payments/ref-SUNDAY10001';
const memberPath='members/'+m1;
const readRecords=async cookie=>(await (await req('/api/workspace',undefined,cookie)).json()).records;
const beforeSunday=(await readRecords(c3))[memberPath];
const publicRecords=await readRecords('');
const publicGroup=publicRecords['groups/tujenge-main'];
assert.equal(publicGroup.memberCount,Object.entries(await readRecords(adminCookie)).filter(([path,member])=>path.startsWith('members/')&&member.status==='active').length);
assert.equal(publicGroup.totalGroupPoolTsh,undefined);
for(const prefix of ['members/','payments/','loans/','weekly_confirmations/']){
 assert.equal(Object.keys(publicRecords).some(path=>path.startsWith(prefix)),false);
}
r=await act('payWithMobileMoney',[weekly],c3);assert.equal(r.status,200);assert.equal((await r.json()).result.pending,true);
assert.deepEqual((await readRecords(c3))[pendingPath],(await readRecords(adminCookie))[pendingPath]);
assert.equal((await readRecords(c2))[pendingPath],undefined);
assert.equal((await readRecords(''))[pendingPath],undefined);
assert.equal((await readRecords(c3))[paymentPath],undefined);
assert.deepEqual((await readRecords(c3))[memberPath],beforeSunday);
assert.equal((await act('payWithMobileMoney',[weekly],c3)).status,400);
assert.equal((await act('verifyWeeklyContribution',['ref-SUNDAY10001'],c3)).status,403);
const correction={id:'ref-SUNDAY10001',reason:'Check the reference against your receipt.'};
assert.equal((await act('returnWeeklyContribution',[correction],c3)).status,403);
assert.equal((await act('returnWeeklyContribution',[correction],adminCookie)).status,200);
assert.equal((await readRecords(c3))[pendingPath].reason,correction.reason);
assert.equal((await readRecords(c2))[pendingPath],undefined);
assert.deepEqual((await readRecords(c3))[memberPath],beforeSunday);
assert.equal((await act('verifyWeeklyContribution',['ref-SUNDAY10001'],adminCookie)).status,409);
assert.equal((await act('payWithMobileMoney',[weekly],c3)).status,200);
assert.equal((await readRecords(c3))[pendingPath].status,'pending');
assert.equal((await act('verifyWeeklyContribution',['ref-SUNDAY10001'],adminCookie)).status,200);
const afterSunday=await readRecords(c3);
assert.equal(afterSunday[pendingPath],undefined);
assert.equal(afterSunday[memberPath].totalSavedTsh,beforeSunday.totalSavedTsh+10000);
assert.equal(afterSunday[memberPath].socialFundTsh,beforeSunday.socialFundTsh+2000);
assert.equal(afterSunday[paymentPath].status,'confirmed');
assert.equal(new Date(afterSunday[paymentPath].contributionWeekStartMs).getUTCHours(),21);
assert.deepEqual(afterSunday[paymentPath],(await readRecords(adminCookie))[paymentPath]);
assert.equal((await act('verifyWeeklyContribution',['ref-SUNDAY10001'],adminCookie)).status,404);
assert.equal((await act('payWithMobileMoney',[weekly],c3)).status,400);
console.log('PASS: Sunday submission, treasurer verification, Hisa and Jamii credit, shared record and duplicate protection.');
r=await act('addGroupDocument',[{title:'Test policy',category:'Policy',content:'Test policy body',visibility:'members',adminName:'forged',adminUid:'forged',memberCount:0}],adminCookie);assert.equal(r.status,200);const documentId=(await r.json()).result;
r=await req('/api/workspace',undefined,adminCookie);data=await r.json();assert.equal(data.records['documents/'+documentId].addedByUid,'admin-owner');
r=await act('addGroupMeeting',[{title:'Test meeting',quarterLabel:'Test quarter',meetingDate:'2026-12-06',meetingTime:'15:00 EAT',location:'Test location',agenda:'Test agenda'}],adminCookie);assert.equal(r.status,200);const meetingId=(await r.json()).result;
assert.equal((await act('toggleMeetingStatus',[{id:meetingId,status:'forged'}],adminCookie)).status,200);
assert.equal((await act('applySundayFineToMember',[{member:{id:m1},fineTsh:5000,weekLabel:'Test week'}],adminCookie)).status,200);
assert.equal((await act('requestMemberLoan',[{member:{id:m1,totalSavedTsh:999999999},principalTsh:999999,durationMonths:3,purpose:'Test loan'}],c3)).status,400);
assert.equal((await req('/api/auth/reset-member',{phone:'0754000101',pin:'371809'},c3)).status,403);
assert.equal((await req('/api/auth/reset-member',{phone:'0754000101',pin:'371809'},adminCookie)).status,200);
assert.equal((await (await req('/api/workspace',undefined,c3)).json()).user,null);
r=await req('/api/auth/login',{phone:'0754000101',pin:'371809'});assert.equal(r.status,200);const c4=r.headers.get('Set-Cookie').split(';')[0];
assert.equal((await req('/api/auth/change',{current:'371809',next:'593718'},c4)).status,200);
assert.equal((await (await req('/api/workspace',undefined,c4)).json()).user,null);
r=await req('/api/auth/change',{current:adminPassword,next:'Changed-local-admin-password-64'},adminCookie);assert.equal(r.status,200);
assert.equal((await (await req('/api/workspace',undefined,adminCookie)).json()).user,null);
adminCookie=r.headers.get('Set-Cookie').split(';')[0];
const concurrent=await Promise.all([act('addGroupDocument',[{title:'Concurrent one',category:'Policy',content:'Concurrent body one',visibility:'members'}],adminCookie),act('addGroupDocument',[{title:'Concurrent two',category:'Policy',content:'Concurrent body two',visibility:'members'}],adminCookie)]);
assert.ok(concurrent.every(r=>r.status===200));const docIds=await Promise.all(concurrent.map(async r=>(await r.json()).result));
data=await (await req('/api/workspace',undefined,adminCookie)).json();assert.ok(docIds.every(id=>data.records['documents/'+id]));
console.log('PASS: admin sign-in, existing document/meeting/fine operations, trusted actor identity, loan limit enforcement, PIN recovery, credential changes, session revocation, and concurrent writes.');
