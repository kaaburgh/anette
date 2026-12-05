import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DurableProject,Conflict} from './durable.mjs';import {fixture,edit,id} from './fixtures.mjs';
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-warm-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function init(root,mode){const p=new DurableProject(root,{mode}),f=fixture(20,5);p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
test('warm incremental and full-replay reference produce identical manifest and snapshot IDs',t=>{
 const a=init(setup(t),'incremental'),b=init(setup(t),'full');t.after(()=>{a.close();b.close();});const old=a.pin();assert.equal(a.stats.replays,1);
 for(let i=0;i<20;i++){
  const edits=[edit(100+i,(i%4)*5)],x=a.publish(a.stage(a.pin(),edits)),y=b.publish(b.stage(b.pin(),edits));
  assert.deepEqual(x,y);assert.equal(a.run(a.pin(),id(1),[5]),6);assert.equal(b.run(b.pin(),id(1),[5]),6);
 }
 assert.equal(a.stats.replays,1);assert.equal(a.stats.incrementalStages,20);assert.ok(a.stats.warmPins>=40);assert.ok(b.stats.replays>20);
 assert.equal(a.run(old,id(1),[100]),101);
});
test('warm cache cannot waive invalid edited witness, corrupt CAS or cross-process head change',t=>{
 const root=setup(t),a=init(root,'incremental'),b=new DurableProject(root);t.after(()=>{a.close();b.close();});
 const old=a.pin(),cached=a.stage(old,[edit(100)]);assert.throws(()=>a.stage(old,[{...edit(100),certificate:[['999','0']]}]),/certificate/);
 const external=b.publish(b.stage(b.pin(),[edit(101)]));assert.throws(()=>a.publish(cached),e=>e instanceof Conflict);
 const before=a.stats.replays;assert.equal(a.pin().generation,external.generation);assert.equal(a.stats.replays,before+1);
 fs.writeFileSync(path.join(root,'blobs',external.manifest),'wrong');assert.throws(()=>a.pin(),/corruption/);assert.equal(a.run(old,id(1),[5]),6);
});
test('reopen performs full replay once; warm optimization remains optional',t=>{
 const root=setup(t),a=init(root,'incremental');const v=a.publish(a.stage(a.pin(),[edit(100)]));a.close();
 const b=new DurableProject(root);t.after(()=>b.close());assert.equal(b.stats.replays,0);assert.equal(b.pin().snapshot,v.snapshot);assert.equal(b.stats.replays,1);assert.equal(b.pin().generation,2);assert.equal(b.stats.replays,1);
 const r=b.rollback(1,2);assert.equal(r.generation,3);assert.equal(b.pin().snapshot,r.snapshot);assert.equal(b.run(b.pin(),id(1),[5]),6);
});
