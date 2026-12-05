import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {spawnSync,fork} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit,req} from './fixture.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-state-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,initial=0,opts={}){const p=new MerkleProject(r,{executable:'transactional-components',...opts}),f=fixture(initial);p.publish(p.bootstrap(f.nodes,f.certificates,f.policy));return p;}
const grants={read:['counter'],invoke:['inc','dec']};
test('explicit read and transition grants, exactly-once retry, conflict, precondition and immutable code pin',t=>{
 const p=init(root(t));t.after(()=>p.close());const old=p.pin(),s=p.stateSession(old,grants),none=p.stateSession(old,{read:[],invoke:[]});
 assert.deepEqual(s.read('counter'),{id:'counter',value:0,version:0,generation:1});
 assert.throws(()=>none.read('counter'),e=>e.code==='forbidden');assert.throws(()=>none.invoke(old,req('x',0)),e=>e.code==='forbidden');
 assert.throws(()=>s.read('other'),e=>e.code==='forbidden');assert.throws(()=>s.invoke(old,req('x',0,1,'other-inc')),e=>e.code==='forbidden');
 assert.throws(()=>s.invoke({...old},req('x',0)),/unknown pinned/);
 assert.throws(()=>s.invoke(old,req('dec0',0,1,'dec')),e=>e.code==='precondition');
 const a=s.invoke(old,req('a',0));assert.equal(a.value,1);assert.equal(a.version,1);assert.equal(a.replayed,false);
 assert.deepEqual(s.invoke(old,req('a',0)),{...a,replayed:true});
 assert.throws(()=>s.invoke(old,req('a',0,0)),e=>e.code==='idempotency_conflict');
 assert.throws(()=>s.invoke(old,req('b',0)),e=>e.code==='state_conflict');assert.throws(()=>s.invoke(old,req('b',1,2)),e=>e.code==='precondition');
 p.publish(p.stage(old,[edit(100)]));const pin=p.pin();assert.throws(()=>s.invoke(old,req('b',1)),e=>e.code==='conflict');assert.deepEqual(s.invoke(old,req('a',0)),{...a,replayed:true});
 assert.equal(s.invoke(pin,req('b',1)).value,2);assert.equal(s.read('counter').generation,2);
 p.rollback(1,2);const rb=p.pin();assert.equal(s.read('counter').value,2);assert.equal(s.read('counter').version,2);assert.equal(s.read('counter').generation,3);assert.equal(s.invoke(rb,req('c',2,1,'dec')).value,1);assert.equal(p.auditState(rb).receipts,3);
});
test('state invariant boundary, rejection does not persist, no-op is still a committed operation',t=>{
 const p=init(root(t),999);t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants);
 assert.equal(s.invoke(pin,req('a',0)).value,1000);assert.throws(()=>s.invoke(pin,req('b',1)),e=>e.code==='precondition');assert.equal(s.read('counter').version,1);
 assert.equal(s.invoke(pin,req('b',1,1,'dec')).value,999);assert.equal(s.invoke(pin,req('c',2,0)).value,999);assert.equal(s.read('counter').version,3);assert.equal(p.auditState(pin).receipts,3);
});
test('reject state policy if transition output is not invariant-preserving or input is not within cell domain',t=>{
 for(const mutate of [f=>f.policy.cells[0].max=999,f=>{f.policy.cells[0].min=1;f.policy.cells[0].initial=1;},f=>f.policy.operations[0].transition='sum']){
  const p=new MerkleProject(root(t),{executable:'transactional-components'}),f=fixture();try{mutate(f);assert.throws(()=>p.bootstrap(f.nodes,f.certificates,f.policy));assert.equal(p.head(),0);assert.equal(p.storage().objects,0);}finally{p.close();}
 }
});
test('state and receipt survive cold recovery, code rollback is not state rollback',t=>{
 const r=root(t),p=init(r),old=p.pin(),s=p.stateSession(old,grants),a=s.invoke(old,req('a',0));p.publish(p.stage(old,[edit(1)]));const v=p.pin();s.invoke(v,req('b',1));p.close();
 assert.throws(()=>new MerkleProject(r,{executable:'typed-optimized-components'}),/policy\/version/);
 const q=new MerkleProject(r,{executable:'transactional-components'});t.after(()=>q.close());const pin=q.pin(),ss=q.stateSession(pin,grants);assert.equal(ss.read('counter').value,2);assert.deepEqual(ss.invoke(q.pin(1),req('a',0)),{...a,replayed:true});q.rollback(1,2);assert.equal(ss.read('counter').version,2);assert.equal(q.auditState(q.pin()).receipts,2);
});
test('fault before state commit rolls back both mutation and request receipt',t=>{
 let fail=false;const p=init(root(t),0,{beforeStateCommit:()=>{if(fail)throw Error('injected state failure');}});t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants);fail=true;
 assert.throws(()=>s.invoke(pin,req('a',0)),/injected/);assert.equal(s.read('counter').version,0);assert.equal(p.auditState(pin).receipts,0);fail=false;assert.equal(s.invoke(pin,req('a',0)).value,1);
});
for(const phase of ['inside','after'])test('state SIGKILL '+phase+' transaction and idempotent retry',t=>{
 const r=root(t),p=init(r);p.close();const w=spawnSync(process.execPath,[fileURLToPath(new URL('./worker.mjs',import.meta.url)),r,phase,'a'],{timeout:30000,encoding:'utf8'});assert.equal(w.signal,'SIGKILL',w.stderr);
 const q=new MerkleProject(r,{executable:'transactional-components'});t.after(()=>q.close());const pin=q.pin(),s=q.stateSession(pin,grants);assert.equal(s.read('counter').value,phase==='inside'?0:1);const a=s.invoke(pin,req('a',0));assert.equal(a.replayed,phase==='after');assert.equal(a.value,1);assert.equal(q.auditState(pin).receipts,1);
});
test('two actual processes contend for one state version, only one receipt commits',async t=>{
 const r=root(t),p=init(r);t.after(()=>p.close());const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 function start(id){const child=fork(worker,[r,'compete',id],{stdio:['ignore','ignore','pipe','ipc']});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});const queue=[],wait=[];let err='';child.stderr.on('data',d=>err+=d);child.on('message',m=>{if(wait.length)wait.shift()(m);else queue.push(m);});const next=()=>queue.length?Promise.resolve(queue.shift()):new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('worker timeout '+err)),30000);wait.push(m=>{clearTimeout(timeout);resolve(m);});});return {child,next};}
 const a=start('a'),b=start('b');for(const m of await Promise.all([a.next(),b.next()]))assert.equal(m.kind,'ready');a.child.send('go');b.child.send('go');
 const result=await Promise.all([a.next(),b.next()]);assert.equal(result.filter(x=>x.kind==='result').length,1);assert.equal(result.filter(x=>x.code==='state_conflict').length,1);assert.equal(p.auditState(p.pin()).receipts,1);
});
for(const corrupt of ['state','receipt','missing'])test('explicit ledger audit detects '+corrupt+' corruption',t=>{
 const r=root(t),p=init(r),pin=p.pin(),s=p.stateSession(pin,grants);s.invoke(pin,req('a',0));s.invoke(pin,req('b',1));p.close();const db=new DatabaseSync(path.join(r,'merkle.sqlite'));
 if(corrupt==='state')db.exec("UPDATE state_cells SET value=3 WHERE id='counter'");
 if(corrupt==='receipt')db.exec("UPDATE state_receipts SET new_value=3 WHERE request_id='a'");
 if(corrupt==='missing')db.exec("DELETE FROM state_receipts WHERE request_id='a'");
 db.close();const q=new MerkleProject(r,{executable:'transactional-components'});t.after(()=>q.close());assert.throws(()=>q.auditState(q.pin()),/state/);
});
