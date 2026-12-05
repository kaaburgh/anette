import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {spawnSync,fork} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit,req} from './fixture.mjs';import {validateMultiPolicy} from './multi.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-multi-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,a=600,b=400,opts={}){const p=new MerkleProject(r,{executable:'transactional-multi-components',...opts}),f=fixture(a,b);p.publish(p.bootstrap(f.nodes,f.certificates,f.policy));return p;}
const grants={read:['a','b'],invoke:['move','back']};
const current=(s)=>s.read(['a','b']).cells.map(x=>[x.value,x.version]);
test('atomic transfer and reverse, shared old-state vector, exact retry and restricted capabilities',t=>{
 const p=init(root(t));t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants);
 const limited=p.stateSession(pin,{read:['a'],invoke:[]});
 assert.deepEqual(current(s),[[600,0],[400,0]]);
 assert.throws(()=>limited.read(['a','b']),e=>e.code==='forbidden');assert.throws(()=>limited.invoke(pin,req('x',[0,0])),e=>e.code==='forbidden');
 assert.throws(()=>s.invoke({...pin},req('x',[0,0])),/unknown pinned/);
 assert.throws(()=>s.invoke(pin,req('x',[0,1])),e=>e.code==='state_conflict');
 assert.throws(()=>s.invoke(pin,req('x',[0,0],2)),e=>e.code==='precondition');
 const a=s.invoke(pin,req('a',[0,0]));assert.deepEqual(a.changes,[{cell:'a',oldValue:600,value:599,version:1},{cell:'b',oldValue:400,value:401,version:1}]);assert.deepEqual(current(s),[[599,1],[401,1]]);
 assert.deepEqual(s.invoke(pin,req('a',[0,0])),{...a,replayed:true});
 assert.throws(()=>s.invoke(pin,req('a',[0,0],0)),e=>e.code==='idempotency_conflict');
 assert.throws(()=>s.invoke(pin,req('a',[0,0],1,'back')),e=>e.code==='idempotency_conflict');
 const b=s.invoke(pin,req('b',[1,1],1,'back'));assert.deepEqual(b.changes,[{cell:'b',oldValue:401,value:400,version:2},{cell:'a',oldValue:599,value:600,version:2}]);assert.deepEqual(current(s),[[600,2],[400,2]]);
 const c=s.invoke(pin,req('c',[2,2],0));assert.equal(c.changes[0].value,600);assert.deepEqual(current(s),[[600,3],[400,3]]);assert.equal(p.auditState(pin).receipts,3);
});
test('policy rejects locally bounded but nonconserving transitions, incompatible preconditions, duplicate cells and invalid initial total',t=>{
 for(const mutate of [
  f=>{const n=f.nodes.find(n=>n.id==='credit');n.contract.affine=['0','0','1','0'];n.implementation={ops:[],result:1};n.tests=n.tests.map(t=>({...t,expected:t.args[1]}));f.certificates.find(c=>c.id==='credit').certificate=[];},
  f=>{const n=f.nodes.find(n=>n.id==='credit');n.contract.inputs=structuredClone(n.contract.inputs);n.contract.inputs[0]=[0,1000];},
  f=>f.policy.operations[0].updates[1].cell='a',
  f=>f.policy.cells[0].initial=601,
  f=>f.policy.invariants[0].terms[0].weight=2
 ]){
  const r=root(t),p=new MerkleProject(r,{executable:'transactional-multi-components'}),f=fixture();try{mutate(f);assert.throws(()=>p.bootstrap(f.nodes,f.certificates,f.policy));assert.equal(p.head(),0);assert.equal(p.storage().objects,0);}finally{p.close();}
 }
 const f=fixture(),n=f.nodes.find(n=>n.id==='credit');n.contract.affine=['0','0','1','0'];assert.throws(()=>validateMultiPolicy(f.policy,id=>f.nodes.find(n=>n.id===id)),/does not preserve linear invariant/);
});
test('precondition failure at domain boundary preserves both cells and receipt chain',t=>{
 const p=init(root(t),1,999);t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants);
 s.invoke(pin,req('a',[0,0]));assert.deepEqual(current(s),[[0,1],[1000,1]]);
 assert.throws(()=>s.invoke(pin,req('b',[1,1])),e=>e.code==='precondition');assert.deepEqual(current(s),[[0,1],[1000,1]]);assert.equal(p.auditState(pin).receipts,1);
 s.invoke(pin,req('b',[1,1],1,'back'));assert.deepEqual(current(s),[[1,2],[999,2]]);
});
test('both state cells survive equivalent code change, stale generation, restart and code rollback',t=>{
 const r=root(t),p=init(r),old=p.pin(),s=p.stateSession(old,grants),a=s.invoke(old,req('a',[0,0]));
 p.publish(p.stage(old,[edit(100)]));const pin=p.pin();assert.throws(()=>s.invoke(old,req('b',[1,1])),e=>e.code==='conflict');assert.deepEqual(s.invoke(old,req('a',[0,0])),{...a,replayed:true});s.invoke(pin,req('b',[1,1]));p.close();
 assert.throws(()=>new MerkleProject(r,{executable:'transactional-components'}),/policy\/version/);
 const q=new MerkleProject(r,{executable:'transactional-multi-components'});t.after(()=>q.close());const ss=q.stateSession(q.pin(),grants);assert.deepEqual(current(ss),[[598,2],[402,2]]);q.rollback(1,2);assert.deepEqual(current(ss),[[598,2],[402,2]]);assert.equal(q.auditState(q.pin()).receipts,2);ss.invoke(q.pin(),req('c',[2,2],1,'back'));assert.deepEqual(current(ss),[[599,3],[401,3]]);
});
test('injected failure rolls back both writes and receipt',t=>{
 let fail=false;const p=init(root(t),600,400,{beforeStateCommit:()=>{if(fail)throw Error('injected multi failure');}});t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants);fail=true;
 assert.throws(()=>s.invoke(pin,req('a',[0,0])),/injected/);assert.deepEqual(current(s),[[600,0],[400,0]]);assert.equal(p.auditState(pin).receipts,0);fail=false;s.invoke(pin,req('a',[0,0]));assert.deepEqual(current(s),[[599,1],[401,1]]);
});
for(const phase of ['inside','after'])test('multi-cell SIGKILL '+phase+' transaction, exact retry',t=>{
 const r=root(t),p=init(r);p.close();const w=spawnSync(process.execPath,[fileURLToPath(new URL('./worker.mjs',import.meta.url)),r,phase,'a'],{timeout:30000,encoding:'utf8'});assert.equal(w.signal,'SIGKILL',w.stderr);
 const q=new MerkleProject(r,{executable:'transactional-multi-components'});t.after(()=>q.close());const pin=q.pin(),s=q.stateSession(pin,grants);
 assert.deepEqual(current(s),phase==='inside'?[[600,0],[400,0]]:[[599,1],[401,1]]);const a=s.invoke(pin,req('a',[0,0]));assert.equal(a.replayed,phase==='after');assert.deepEqual(current(s),[[599,1],[401,1]]);assert.equal(q.auditState(pin).receipts,1);
});
test('two actual processes contend on the same pair; no partial commits',async t=>{
 const r=root(t),p=init(r);t.after(()=>p.close());const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 function start(id){const child=fork(worker,[r,'compete',id],{stdio:['ignore','ignore','pipe','ipc']});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});const queue=[],wait=[];let err='';child.stderr.on('data',d=>err+=d);child.on('message',m=>{if(wait.length)wait.shift()(m);else queue.push(m);});const next=()=>queue.length?Promise.resolve(queue.shift()):new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('worker timeout '+err)),30000);wait.push(m=>{clearTimeout(timeout);resolve(m);});});return {child,next};}
 const a=start('a'),b=start('b');for(const m of await Promise.all([a.next(),b.next()]))assert.equal(m.kind,'ready');a.child.send('go');b.child.send('go');
 const result=await Promise.all([a.next(),b.next()]);assert.equal(result.filter(x=>x.kind==='result').length,1);assert.equal(result.filter(x=>x.code==='state_conflict').length,1);assert.deepEqual(current(p.stateSession(p.pin(),grants)),[[599,1],[401,1]]);assert.equal(p.auditState(p.pin()).receipts,1);
});
for(const corrupt of ['invariant','balanced-state','receipt','missing'])test('cold invariant or full ledger audit detects '+corrupt,t=>{
 const r=root(t),p=init(r),pin=p.pin(),s=p.stateSession(pin,grants);s.invoke(pin,req('a',[0,0]));s.invoke(pin,req('b',[1,1]));p.close();const db=new DatabaseSync(path.join(r,'merkle.sqlite'));
 if(corrupt==='invariant')db.exec("UPDATE state_cells SET value=value+1 WHERE id='a'");
 if(corrupt==='balanced-state')db.exec("UPDATE state_cells SET value=value+1 WHERE id='a'; UPDATE state_cells SET value=value-1 WHERE id='b'");
 if(corrupt==='receipt')db.exec("UPDATE multi_receipts SET result='[]' WHERE request_id='a'");
 if(corrupt==='missing')db.exec("DELETE FROM multi_receipts WHERE request_id='a'");
 db.close();const q=new MerkleProject(r,{executable:'transactional-multi-components'});t.after(()=>q.close());assert.throws(()=>q.auditState(q.pin()),/state/);
});
