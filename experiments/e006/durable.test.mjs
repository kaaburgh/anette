import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fork} from 'node:child_process';
import {DurableProject,Conflict,RebaseConflict} from './durable.mjs';import {fixture,edit,id} from './fixtures.mjs';
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-durable-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function init(root){const p=new DurableProject(root),f=fixture(),b=p.bootstrap(f.nodes,f.certificates);assert.equal(p.head(),0);p.publish(b);return p;}
function worker(t,root,mode,k){
 const child=fork(new URL('./worker.mjs',import.meta.url),[root,mode,String(k)],{stdio:['ignore','ignore','pipe','ipc']});let err='',messages=[],waiters=[];
 child.stderr.on('data',d=>err+=d);child.on('message',m=>{if(waiters.length)waiters.shift().resolve(m);else messages.push(m);});
 const exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{for(const w of waiters)w.reject(Error('child exited '+code+'/'+signal+': '+err));waiters=[];resolve({code,signal});});});
 t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});
 const timeout=(promise)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('worker timeout: '+err)),20000);timer.unref();})]).finally(()=>clearTimeout(timer));};
 return {child,next:()=>timeout(messages.length?Promise.resolve(messages.shift()):new Promise((resolve,reject)=>waiters.push({resolve,reject}))),exit:()=>timeout(exited)};
}
test('bootstrap, persistent revision replay, old pin, rollback and stale generation',t=>{
 const root=setup(t),p=init(root),v1=p.pin(),a=p.stage(v1,[edit(100)]),b=p.stage(v1,[edit(101)]);
 assert.equal(p.head(),1);assert.equal(p.run(v1,id(1),[5]),6);const v2=p.publish(a);assert.equal(v2.generation,2);assert.throws(()=>p.publish(b),e=>e instanceof Conflict);
 assert.equal(p.run(v1,id(1),[5]),6);p.close();
 const q=new DurableProject(root);t.after(()=>q.close());assert.equal(q.head(),2);assert.equal(q.run(q.pin(2),id(1),[100]),101);assert.equal(q.pin(1).snapshot,v1.snapshot);
 const restored=q.rollback(1,2);assert.equal(restored.generation,3);assert.equal(restored.snapshot,v1.snapshot);assert.equal(restored.manifest,v1.manifest);
 assert.throws(()=>q.rollback(2,1),e=>e instanceof Conflict);assert.deepEqual(q.history().map(r=>[r.generation,r.previous_generation,r.kind,r.source_generation]),[[1,null,'bootstrap',null],[2,1,'publish',null],[3,2,'rollback',1]]);
});
test('unverified or forged candidates and silent spec changes rejected',t=>{
 const root=setup(t),p=init(root);t.after(()=>p.close());const v=p.pin(),e=edit(100);
 assert.throws(()=>p.stage(v,[{...e,contract:{}}]),/shape/);assert.throws(()=>p.stage(v,[e,e]),/duplicate/);
 assert.throws(()=>p.stage(v,[{...e,certificate:[['999','0']]}]),/certificate/);
 assert.throws(()=>p.stage(v,[{...e,implementation:{...e.implementation,result:0}}]),e=>e.code==='postcondition');
 assert.throws(()=>p.stage({...v},[e]),/unknown pinned/);assert.throws(()=>p.publish({baseGeneration:1,manifest:v.manifest,snapshot:v.snapshot}),/unknown candidate/);
 assert.equal(p.head(),1);assert.equal(p.history().length,1);
});
test('content corruption fails closed after restart and before publication',t=>{
 const root=setup(t),p=init(root),v=p.pin(),c=p.stage(v,[edit(100)]);
 fs.writeFileSync(path.join(root,'blobs',c.manifest),'wrong');assert.throws(()=>p.publish(c),/corruption/);assert.equal(p.head(),1);
 fs.writeFileSync(path.join(root,'blobs',v.manifest),'wrong');p.close();const q=new DurableProject(root);t.after(()=>q.close());assert.throws(()=>q.pin(),/corruption/);
});
test('two independent publishers on same base: exactly one commits',async t=>{
 const root=setup(t),p=init(root);const old=p.pin();t.after(()=>p.close());const a=worker(t,root,'publish',100),b=worker(t,root,'publish',101);
 for(const m of await Promise.all([a.next(),b.next()]))assert.equal(m.kind,'ready');
 a.child.send('go');b.child.send('go');const results=await Promise.all([a.next(),b.next()]);
 assert.equal(results.filter(r=>r.kind==='result').length,1);assert.equal(results.filter(r=>r.kind==='error'&&r.code==='conflict').length,1);
 await Promise.all([a.exit(),b.exit()]);assert.equal(p.head(),2);assert.equal(p.history().length,2);assert.equal(p.run(old,id(1),[5]),6);assert.equal(p.run(p.pin(),id(1),[5]),6);
});
for(const mode of ['crash-before','crash-in-tx','crash-after'])test('SIGKILL '+mode+' recovers atomic head and history',async t=>{
 const root=setup(t),p=init(root);p.close();const w=worker(t,root,mode,100);const ready=await w.next();assert.equal(ready.kind,'ready');
 if(mode==='crash-before')w.child.kill('SIGKILL');else w.child.send('go');
 assert.equal((await w.exit()).signal,'SIGKILL');const q=new DurableProject(root);t.after(()=>q.close());const expected=mode==='crash-after'?2:1;
 assert.equal(q.head(),expected);assert.equal(q.history().length,expected);assert.equal(q.run(q.pin(),id(1),[5]),6);assert.ok(fs.existsSync(path.join(root,'blobs',ready.manifest)));
 if(expected===1){const candidate=q.stage(q.pin(),[edit(100)]);assert.equal(candidate.manifest,ready.manifest);assert.equal(q.publish(candidate).generation,2);}
});
test('throw between SQL writes and COMMIT rolls back actual transaction',t=>{
 const root=setup(t),p=init(root);p.close();const q=new DurableProject(root,{beforeCommit:()=>{throw Error('injected failure');}});t.after(()=>q.close());const c=q.stage(q.pin(),[edit(100)]);assert.throws(()=>q.publish(c),/injected failure/);assert.equal(q.head(),1);assert.equal(q.history().length,1);
});

test('disjoint edits rebase onto new head; independently verified merged snapshot',t=>{
 const root=setup(t),p=new DurableProject(root),f=fixture(4,2);t.after(()=>p.close());p.publish(p.bootstrap(f.nodes,f.certificates));
 const v1=p.pin(),a=p.stage(v1,[edit(100,0)]),b=p.stage(v1,[edit(101,2)]);
 const v2=p.publish(a);assert.throws(()=>p.publish(b),e=>e instanceof Conflict);
 const rebased=p.rebase(b);assert.equal(rebased.baseGeneration,v2.generation);assert.equal(p.head(),2);const v3=p.publish(rebased);assert.equal(v3.generation,3);
 const bytes=JSON.parse(fs.readFileSync(path.join(root,'blobs',v3.manifest),'utf8'));assert.equal(bytes.nodes.find(n=>n.id===id(0)).implementation.ops[0].value,100);assert.equal(bytes.nodes.find(n=>n.id===id(2)).implementation.ops[0].value,101);
 for(let i=0;i<4;i++){assert.equal(p.run(p.pin(3),id(i),[5]),6);assert.equal(p.run(v1,id(i),[5]),6);}
});
test('overlapping component edits conflict and rebase never bypasses generation checks',t=>{
 const root=setup(t),p=init(root);t.after(()=>p.close());const v1=p.pin(),a=p.stage(v1,[edit(100)]),b=p.stage(v1,[edit(101)]);const v2=p.publish(a);
 assert.throws(()=>p.rebase(b),e=>e instanceof RebaseConflict&&e.ids.length===1&&e.ids[0]===id(0));assert.equal(p.head(),2);
 const v3=p.rollback(1,v2.generation),rebased=p.rebase(b);assert.equal(rebased.baseGeneration,v3.generation);assert.throws(()=>p.publish(b),e=>e instanceof Conflict);
 p.publish(p.stage(p.pin(),[edit(102)]));assert.throws(()=>p.publish(rebased),e=>e instanceof Conflict);
});
