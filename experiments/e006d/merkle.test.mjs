import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {spawnSync,fork} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from './merkle-project.mjs';import {DurableProject,Conflict} from '../e006/durable.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-merkle-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,n=20,g=5){const p=new MerkleProject(r),f=fixture(n,g);p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
test('Merkle warm publication agrees with full manifest reference and fresh Merkle reconstruction',t=>{
 const a=init(root(t)),b=new DurableProject(root(t)),f=fixture(20,5);b.publish(b.bootstrap(f.nodes,f.certificates));t.after(()=>{a.close();b.close();});const old=a.pin(),initial=a.storage();
 assert.equal(old.snapshot,b.pin().snapshot);
 for(let i=0;i<20;i++){const e=[edit(100+i,(i%4)*5)],x=a.publish(a.stage(a.pin(),e)),y=b.publish(b.stage(b.pin(),e));assert.equal(x.snapshot,y.snapshot);assert.ok(x.newObjects<=7);assert.equal(a.run(a.pin(),id(1),[5]),6);}
 assert.equal(a.stats.replays,1);assert.equal(a.stats.incrementalStages,20);assert.equal(a.run(old,id(1),[5]),6);
 const pin=a.pin(),m=a.exportManifest(pin),c=new MerkleProject(root(t));t.after(()=>c.close());const rebuilt=c.publish(c.bootstrap(m.nodes,m.certificates));assert.equal(rebuilt.root,pin.root);assert.equal(rebuilt.snapshot,pin.snapshot);assert.ok(a.storage().bytes>initial.bytes);assert.deepEqual(a.audit(),{generation:pin.generation,root:pin.root,snapshot:pin.snapshot});
});
test('single sparse edit writes only path, no-op deduplicates all objects, rollback creates generation',t=>{
 const p=init(root(t),1000,100);t.after(()=>p.close());const v1=p.pin(),s=p.storage(),c=p.stage(v1,[edit(10000)]),v2=p.publish(c);
 assert.ok(v2.newObjects<=12);assert.ok(v2.newBytes<5000);assert.equal(p.storage().objects-s.objects,v2.newObjects);assert.equal(p.storage().bytes-s.bytes,v2.newBytes);
 const noop=p.publish(p.stage(p.pin(),[edit(10000)]));assert.equal(noop.root,v2.root);assert.equal(noop.newObjects,0);assert.equal(noop.newBytes,0);
 const rb=p.rollback(1,3);assert.equal(rb.generation,4);assert.equal(rb.root,v1.root);assert.equal(rb.snapshot,v1.snapshot);assert.equal(rb.newObjects,0);
 assert.throws(()=>p.publish(c),e=>e instanceof Conflict);assert.equal(p.run(v1,id(1),[5]),6);
});
test('private candidates, invalid witnesses and static edits rejected before writing objects',t=>{
 const p=init(root(t));t.after(()=>p.close());const v=p.pin(),s=p.storage();
 assert.throws(()=>p.stage(v,[{...edit(100),certificate:[['999','0']]}]),/certificate/);
 assert.throws(()=>p.stage(v,[{...edit(100),contract:{}}]),/shape/);
 assert.throws(()=>p.stage(v,[edit(100),edit(101)]),/duplicate/);
 assert.throws(()=>p.stage({...v},[edit(100)]),/unknown pinned/);
 assert.throws(()=>p.publish({baseGeneration:1,root:v.root,snapshot:v.snapshot}),/unknown candidate/);
 assert.deepEqual(p.storage(),s);assert.equal(p.head(),1);
});
test('multi-edit and odd tree size preserve identities, restart fully replays, old pin survives',t=>{
 const r=root(t),p=init(r,21,5),v1=p.pin(),c=p.stage(v1,[edit(101,0),edit(102,20)]),v2=p.publish(c);assert.equal(p.run(v1,id(1),[5]),6);p.close();
 const q=new MerkleProject(r);t.after(()=>q.close());assert.equal(q.stats.replays,0);const pin=q.pin();assert.equal(pin.root,v2.root);assert.equal(q.stats.replays,1);assert.equal(q.pin().snapshot,v2.snapshot);assert.equal(q.stats.replays,1);
 const m=q.exportManifest(pin);assert.equal(m.nodes[0].implementation.ops[0].value,101);assert.equal(m.nodes[20].implementation.ops[0].value,102);
});
test('corrupt descendant fails full audit and cold replay; warm execution uses prior immutable memory',t=>{
 const r=root(t),p=init(r),pin=p.pin(),db=new DatabaseSync(path.join(r,'merkle.sqlite'));
 const rows=db.prepare('SELECT digest,payload FROM objects').all(),leaf=rows.find(x=>JSON.parse(Buffer.from(x.payload).toString()).kind==='leaf');
 assert.ok(leaf);db.prepare('UPDATE objects SET payload=? WHERE digest=?').run(Buffer.from('corrupt'),leaf.digest);db.close();
 assert.equal(p.run(pin,id(1),[5]),6);assert.throws(()=>p.audit(),/corruption/);p.close();
 const q=new MerkleProject(r);t.after(()=>q.close());assert.throws(()=>q.pin(),/corruption/);
});
for(const phase of ['inside','after'])test('SIGKILL '+phase+' transaction preserves consistent Merkle root and object set',t=>{
 const r=root(t),p=init(r),before=p.storage(),v1=p.pin();p.close();
 const w=spawnSync(process.execPath,[fileURLToPath(new URL('./worker.mjs',import.meta.url)),r,phase,'100'],{timeout:30000,encoding:'utf8'});assert.equal(w.signal,'SIGKILL',w.stderr);assert.equal(w.error,undefined);
 const q=new MerkleProject(r);t.after(()=>q.close());const g=phase==='inside'?1:2;assert.equal(q.head(),g);assert.equal(q.history().length,g);assert.equal(q.run(q.pin(),id(1),[5]),6);
 if(phase==='inside'){assert.deepEqual(q.storage(),before);assert.equal(q.pin().root,v1.root);}else{assert.ok(q.storage().objects>before.objects);assert.notEqual(q.pin().root,v1.root);}
 q.audit();
});
test('two actual processes stage against same head; exactly one atomic update wins',async t=>{
 const r=root(t),p=init(r);t.after(()=>p.close());const before=p.storage(),worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 function start(k){const child=fork(worker,[r,'compete',String(k)],{stdio:['ignore','ignore','pipe','ipc']});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});let error='';child.stderr.on('data',d=>error+=d);const messages=[],waiters=[];child.on('message',m=>{if(waiters.length)waiters.shift()(m);else messages.push(m);});const next=()=>messages.length?Promise.resolve(messages.shift()):new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('worker timeout '+error)),30000);waiters.push(m=>{clearTimeout(timer);resolve(m);});});return {child,next};}
 const a=start(100),b=start(101);for(const m of await Promise.all([a.next(),b.next()]))assert.equal(m.kind,'ready');
 a.child.send('go');b.child.send('go');const results=await Promise.all([a.next(),b.next()]);const winners=results.filter(m=>m.kind==='result');
 assert.equal(winners.length,1);assert.equal(results.filter(m=>m.kind==='error'&&m.code==='conflict').length,1);assert.equal(p.head(),2);assert.equal(p.storage().objects-before.objects,winners[0].newObjects);assert.equal(p.run(p.pin(),id(1),[5]),6);p.audit();
});
