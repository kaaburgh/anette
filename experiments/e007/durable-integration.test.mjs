import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DurableProject} from '../e006/durable.mjs';import {VerifiedWasmRuntime} from './wasm.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
test('durable verified snapshots materialize into Wasm across publication and restart',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-exe-durable-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const p=new DurableProject(root),f=fixture(20,5);let last;
 try{
  p.publish(p.bootstrap(f.nodes,f.certificates));const a=p.pin(),rt=new VerifiedWasmRuntime(p),d1=rt.development(a),r1=rt.release(a),prev=rt.stats;
  const c=p.stage(a,[edit(100)]);assert.throws(()=>rt.development(c),/unknown pinned/);p.publish(c);const b=p.pin(),d2=rt.development(b),r2=rt.release(b);
  assert.equal(rt.stats.developmentCompiles,prev.developmentCompiles+1);assert.equal(d2.snapshot,b.snapshot);assert.notEqual(r1.digest,r2.digest);assert.notEqual(rt.inspect(d1,id(0)).digest,rt.inspect(d2,id(0)).digest);
  for(const x of [0,5,100])for(let i=0;i<20;i++){assert.equal(rt.run(d1,id(i),[x]),p.run(a,id(i),[x]));assert.equal(rt.run(d2,id(i),[x]),p.run(b,id(i),[x]));assert.equal(rt.run(r2,id(i),[x]),x+1);}
  last={snapshot:b.snapshot,digest:r2.digest,artifact:rt.artifact(r2)};
 }finally{p.close();}
 const q=new DurableProject(root);t.after(()=>q.close());const b=q.pin(),rt=new VerifiedWasmRuntime(q),d=rt.development(b),r=rt.release(b);
 assert.equal(b.snapshot,last.snapshot);assert.equal(r.digest,last.digest);assert.deepEqual(rt.artifact(r),last.artifact);assert.equal(rt.run(d,id(1),[100]),101);assert.equal(rt.run(r,id(1),[100]),101);assert.throws(()=>rt.development({...b}),/unknown pinned/);
});
