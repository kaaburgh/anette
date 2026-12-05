import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {spawnSync,fork} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,req,edit} from './fixture.mjs';import {deliver} from './sink.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-outbox-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,options={}){const p=new MerkleProject(r,{executable:'transactional-outbox-components',...options}),f=fixture();p.publish(p.bootstrap(f.nodes,f.certificates,f.policy));return p;}
const grants={read:['a','b'],invoke:['move','back']};
const counts=(p,pin)=>p.auditState(pin).effects;
test('atomic checked outbox payload, distinct grants, stable idempotency and lease fencing',t=>{
 let now=1000;const p=init(root(t),{effectClock:()=>now});t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants),movement=p.effectSession(pin,{deliver:['movement']}),balance=p.effectSession(pin,{deliver:['balance']}),none=p.effectSession(pin,{deliver:[]});
 assert.equal(none.claim(),null);assert.equal(movement.claim(),null);
 const a=s.invoke(pin,req('a',[0,0]));assert.deepEqual(counts(p,pin),{total:2,pending:2,leased:0,delivered:0});assert.deepEqual(s.invoke(pin,req('a',[0,0])),{...a,replayed:true});
 const x=movement.claim({leaseMs:100});assert.equal(x.payload,1);assert.equal(x.effect,'movement');assert.equal(x.requestId,'a');assert.equal(x.ordinal,0);assert.equal(x.attempt,1);assert.equal(x.leaseUntil,1100);
 assert.equal(movement.claim(),null);assert.throws(()=>balance.ack(x.deliveryKey,x.leaseToken),e=>e.code==='forbidden');assert.throws(()=>none.ack(x.deliveryKey,x.leaseToken),e=>e.code==='forbidden');
 const y=balance.claim();assert.equal(y.payload,599);assert.equal(y.ordinal,1);assert.notEqual(y.deliveryKey,x.deliveryKey);assert.deepEqual(balance.ack(y.deliveryKey,y.leaseToken),{delivered:true,replayed:false});assert.deepEqual(balance.ack(y.deliveryKey,y.leaseToken),{delivered:true,replayed:true});
 now=1100;assert.throws(()=>movement.ack(x.deliveryKey,x.leaseToken),e=>e.code==='lease_conflict');
 const z=movement.claim({leaseMs:100});assert.equal(z.deliveryKey,x.deliveryKey);assert.notEqual(z.leaseToken,x.leaseToken);assert.equal(z.attempt,2);assert.throws(()=>movement.ack(x.deliveryKey,x.leaseToken),e=>e.code==='lease_conflict');
 movement.release(z.deliveryKey,z.leaseToken);const w=movement.claim();assert.equal(w.deliveryKey,x.deliveryKey);assert.equal(w.attempt,3);movement.ack(w.deliveryKey,w.leaseToken);
 assert.deepEqual(counts(p,pin),{total:2,pending:0,leased:0,delivered:2});assert.equal(movement.claim(),null);
});
test('rejected operation or injected fault leaves both state and outbox unchanged',t=>{
 let fail=false;const p=init(root(t),{beforeStateCommit:()=>{if(fail)throw Error('injected outbox failure');}});t.after(()=>p.close());const pin=p.pin(),s=p.stateSession(pin,grants);
 assert.throws(()=>s.invoke(pin,req('a',[0,0],2)),e=>e.code==='precondition');assert.equal(counts(p,pin).total,0);
 fail=true;assert.throws(()=>s.invoke(pin,req('a',[0,0])),/injected/);assert.deepEqual(s.read(['a','b']).cells.map(x=>[x.value,x.version]),[[600,0],[400,0]]);assert.equal(counts(p,pin).total,0);
 fail=false;s.invoke(pin,req('a',[0,0]));assert.equal(counts(p,pin).total,2);
});
test('policy rejects unknown effect, incompatible input domain, invalid output range and user namespace',t=>{
 for(const mutate of [f=>f.policy.operations[0].effects[0].effect='unknown',f=>f.policy.effects[0].max=0,f=>{const n=f.nodes.find(n=>n.id==='emitAmount');n.contract.inputs=structuredClone(n.contract.inputs);n.contract.inputs[0]=[0,1000];},f=>f.policy.namespace='a'.repeat(32)]){
  const r=root(t),p=new MerkleProject(r,{executable:'transactional-outbox-components'}),f=fixture();try{mutate(f);assert.throws(()=>p.bootstrap(f.nodes,f.certificates,f.policy));assert.equal(p.head(),0);assert.equal(p.storage().objects,0);}finally{p.close();}
 }
});
test('namespace isolates independently initialized projects, pending effects survive code rollback and restart',t=>{
 const r=root(t),r2=root(t),p=init(r),other=init(r2);t.after(()=>other.close());const old=p.pin(),s=p.stateSession(old,grants),q=other.pin();
 s.invoke(old,req('a',[0,0]));other.stateSession(q,grants).invoke(q,req('a',[0,0]));
 const x=p.effectSession(old,{deliver:['movement']}).claim(),y=other.effectSession(q,{deliver:['movement']}).claim();assert.notEqual(x.deliveryKey,y.deliveryKey);
 p.publish(p.stage(old,[edit(1)]));p.rollback(1,2);p.close();
 assert.throws(()=>new MerkleProject(r,{executable:'transactional-multi-components'}),/policy\/version/);
 const restored=new MerkleProject(r,{executable:'transactional-outbox-components'});t.after(()=>restored.close());const pin=restored.pin(),effects=restored.effectSession(pin,{deliver:['movement']});
 assert.equal(pin.generation,3);assert.equal(effects.claim(),null);effects.ack(x.deliveryKey,x.leaseToken);assert.deepEqual(counts(restored,pin),{total:2,pending:1,leased:0,delivered:1});
});
for(const phase of ['state-inside','state-after'])test('actual SIGKILL '+phase+' preserves atomic state and outbox',t=>{
 const r=root(t),p=init(r);p.close();const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 const result=spawnSync(process.execPath,[worker,r,phase],{timeout:30000,encoding:'utf8'});assert.equal(result.signal,'SIGKILL',result.stderr);
 const q=new MerkleProject(r,{executable:'transactional-outbox-components'});t.after(()=>q.close());const pin=q.pin(),s=q.stateSession(pin,grants);
 assert.equal(counts(q,pin).total,phase==='state-inside'?0:2);assert.equal(s.read(['a']).cells[0].value,phase==='state-inside'?600:599);
 const a=s.invoke(pin,req('a',[0,0]));assert.equal(a.replayed,phase==='state-after');assert.equal(counts(q,pin).total,2);
});
test('actual worker crash after external sink commit before ack; stable key deduplicates retry',t=>{
 const r=root(t),p=init(r),pin=p.pin();p.stateSession(pin,grants).invoke(pin,req('a',[0,0]));p.close();
 const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url)),result=spawnSync(process.execPath,[worker,r,'deliver-crash'],{timeout:30000,encoding:'utf8'});assert.equal(result.signal,'SIGKILL',result.stderr);
 const q=new MerkleProject(r,{executable:'transactional-outbox-components',effectClock:()=>1200});t.after(()=>q.close());const head=q.pin(),s=q.effectSession(head,{deliver:['movement']});assert.equal(counts(q,head).leased,1);
 const x=s.claim({leaseMs:100});assert.equal(x.attempt,2);assert.equal(deliver(path.join(r,'sink.sqlite'),x).replayed,true);s.ack(x.deliveryKey,x.leaseToken);
 const db=new DatabaseSync(path.join(r,'sink.sqlite'));try{assert.equal(db.prepare('SELECT count(*) AS n FROM received').get().n,1);}finally{db.close();}
 assert.equal(counts(q,head).delivered,1);
});
test('two actual processes contend for one delivery lease',async t=>{
 const r=root(t),p=init(r,{effectClock:()=>1000});t.after(()=>p.close());const pin=p.pin();p.stateSession(pin,grants).invoke(pin,req('a',[0,0]));const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 function start(){const child=fork(worker,[r,'compete'],{stdio:['ignore','ignore','pipe','ipc']});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});const queue=[],wait=[];let err='';child.stderr.on('data',d=>err+=d);child.on('message',m=>{if(wait.length)wait.shift()(m);else queue.push(m);});const next=()=>queue.length?Promise.resolve(queue.shift()):new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('worker timeout '+err)),30000);wait.push(m=>{clearTimeout(timeout);resolve(m);});});return {child,next};}
 const a=start(),b=start();for(const m of await Promise.all([a.next(),b.next()]))assert.equal(m.kind,'ready');a.child.send('go');b.child.send('go');
 const res=await Promise.all([a.next(),b.next()]);assert.equal(res.filter(x=>x.item!==null).length,1);assert.equal(counts(p,pin).leased,1);
});
for(const corruption of ['payload','missing','status','identity'])test('explicit audit detects '+corruption+' outbox corruption',t=>{
 const r=root(t),p=init(r),pin=p.pin();p.stateSession(pin,grants).invoke(pin,req('a',[0,0]));p.close();const db=new DatabaseSync(path.join(r,'merkle.sqlite'));
 if(corruption==='payload')db.exec("UPDATE outbox SET payload=0 WHERE effect='movement'");
 if(corruption==='missing')db.exec("DELETE FROM outbox WHERE effect='movement'");
 if(corruption==='status')db.exec("UPDATE outbox SET status='delivered' WHERE effect='movement'");
 if(corruption==='identity')db.exec("UPDATE outbox SET delivery_key='bad' WHERE effect='movement'");
 db.close();const q=new MerkleProject(r,{executable:'transactional-outbox-components'});t.after(()=>q.close());assert.throws(()=>q.auditState(q.pin()),/outbox|effect/);
});
