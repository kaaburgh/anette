import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DurableProject,Conflict} from '../e006/durable.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';import {prepareExecutable} from './wasm.mjs';import {ProofProject} from '../e005/project.mjs';import {DatabaseSync} from 'node:sqlite';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-gate-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function run(p,pin,x=5){const b=p.executableArtifact(pin),instance=new WebAssembly.Instance(new WebAssembly.Module(b));return instance.exports[id(1)](x);}
test('verified candidate export requires all evidence and authentic handle',()=>{
 const f=fixture(2),p=new ProofProject(f.nodes),c=p.bootstrap;
 assert.throws(()=>p.exportReadyCandidate(c),/evidence missing/);assert.throws(()=>p.exportReadyCandidate({...c}),/unknown candidate/);
 for(const k of p.pending(c).verify)p.verify(c,k,p.derive(c,k));
 assert.throws(()=>p.exportReadyCandidate(c),/evidence missing/);
 for(const k of p.pending(c).test)p.test(c,k);
 assert.equal(p.exportReadyCandidate(c).length,2);assert.equal(p.active,null);
});
test('gated durable publication binds executable digest to revision; restart, rollback, stale candidate',t=>{
 const r=root(t),f=fixture(2),p=new DurableProject(r,{executableGate:prepareExecutable});
 const b=p.bootstrap(f.nodes,f.certificates);assert.equal(p.head(),0);assert.match(b.executable,/^[0-9a-f]{64}$/);
 const v1=p.publish(b),old=p.pin(),a=p.stage(old,[edit(100)]),stale=p.stage(old,[edit(101)]);
 assert.equal(p.head(),1);assert.notEqual(a.executable,v1.executable);
 assert.equal(run(p,old),6);const v2=p.publish(a);assert.equal(v2.executable,a.executable);
 assert.throws(()=>p.publish(stale),e=>e instanceof Conflict);assert.equal(run(p,p.pin()),6);assert.equal(run(p,old),6);p.close();
 assert.throws(()=>new DurableProject(r),/policy\/version/);
 const q=new DurableProject(r,{executableGate:prepareExecutable});t.after(()=>q.close());
 assert.equal(q.pin().executable,v2.executable);assert.equal(run(q,q.pin()),6);
 const v3=q.rollback(1,2);assert.equal(v3.executable,v1.executable);assert.equal(q.history()[2].executable,v1.executable);
 assert.equal(run(q,q.pin()),6);assert.equal(q.head(),3);
});
test('compile/gate failure leaves durable head unchanged; no policy bypass',t=>{
 const r=root(t),f=fixture(2);let fail=false;
 const p=new DurableProject(r,{executableGate:(records,b)=>{if(fail)throw Error('injected executable preparation failure');return prepareExecutable(records,b);}});t.after(()=>p.close());
 p.publish(p.bootstrap(f.nodes,f.certificates));const old=p.pin();fail=true;
 assert.throws(()=>p.stage(old,[edit(100)]),/injected executable/);assert.equal(p.head(),1);assert.equal(p.history().length,1);assert.equal(run(p,old),6);
});
test('corrupt prepared executable blocks publication and corrupt published executable fails recovery',t=>{
 const r=root(t),f=fixture(2),p=new DurableProject(r,{executableGate:prepareExecutable});t.after(()=>p.close());
 p.publish(p.bootstrap(f.nodes,f.certificates));const old=p.pin(),c=p.stage(old,[edit(100)]);
 fs.writeFileSync(path.join(r,'blobs',c.executable),'wrong');assert.throws(()=>p.publish(c),/corruption/);assert.equal(p.head(),1);
 fs.writeFileSync(path.join(r,'blobs',old.executable),'wrong');assert.throws(()=>p.pin(),/corruption/);assert.throws(()=>p.executableArtifact(old),/corruption/);
});
test('failed SQL transaction does not expose a successfully prepared executable',t=>{
 const r=root(t),f=fixture(2);let fail=false;
 const p=new DurableProject(r,{executableGate:prepareExecutable,beforeCommit:()=>{if(fail)throw Error('injected SQL failure');}});t.after(()=>p.close());
 p.publish(p.bootstrap(f.nodes,f.certificates));const old=p.pin(),c=p.stage(old,[edit(100)]);
 fail=true;assert.throws(()=>p.publish(c),/injected SQL/);assert.equal(p.head(),1);assert.equal(p.pin().executable,old.executable);assert.equal(run(p,old),6);
});
test('gated store cannot reinterpret existing ungated database',t=>{
 const r=root(t),p=new DurableProject(r);p.close();assert.throws(()=>new DurableProject(r,{executableGate:prepareExecutable}),/policy\/version/);
});

test('valid but wrong executable digest cannot be substituted on recovery',t=>{
 const r=root(t),f=fixture(2),p=new DurableProject(r,{executableGate:prepareExecutable});
 const v1=p.publish(p.bootstrap(f.nodes,f.certificates)),v2=p.publish(p.stage(p.pin(),[edit(100)]));
 assert.notEqual(v1.executable,v2.executable);p.close();
 // Fault injection into trusted DB: both objects have valid hashes and valid Wasm.
 // Exact translation validation must still reject the wrong version.
 const db=new DatabaseSync(path.join(r,'publication.sqlite'));db.prepare('UPDATE revisions SET executable=? WHERE generation=2').run(v1.executable);db.close();
 const q=new DurableProject(r,{executableGate:prepareExecutable});t.after(()=>q.close());assert.throws(()=>q.pin(2));assert.equal(run(q,q.pin(1)),6);
});
for(const phase of ['inside','after'])test('gated publication survives SIGKILL '+phase+' transaction',t=>{
 const r=root(t),f=fixture(2),p=new DurableProject(r,{executableGate:prepareExecutable});const v1=p.publish(p.bootstrap(f.nodes,f.certificates));p.close();
 const w=spawnSync(process.execPath,[fileURLToPath(new URL('./gate-crash-worker.mjs',import.meta.url)),r,phase],{timeout:30000,encoding:'utf8'});
 assert.equal(w.signal,'SIGKILL',w.stderr);assert.equal(w.error,undefined);
 const q=new DurableProject(r,{executableGate:prepareExecutable});t.after(()=>q.close());const g=phase==='inside'?1:2;assert.equal(q.head(),g);assert.equal(q.history().length,g);
 const pin=q.pin();assert.equal(run(q,pin),6);assert.equal(pin.executable===v1.executable,phase==='inside');
 assert.equal(run(q,q.pin(1)),6);
});
