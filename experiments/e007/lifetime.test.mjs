import test from 'node:test';import assert from 'node:assert/strict';import {ProofProject} from '../e005/project.mjs';import {VerifiedWasmRuntime} from './wasm.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
function publish(p,c){for(const k of p.pending(c).verify)p.verify(c,k,p.derive(c,k));for(const k of p.pending(c).test)assert.equal(p.test(c,k).status,'passed');return p.publish(c);}
test('disposed slot ranges reused without overwriting live pins; stale handles stay invalid',()=>{
 const f=fixture(4,2),p=new ProofProject(f.nodes),v=publish(p,p.bootstrap),rt=new VerifiedWasmRuntime(p,{maxSlots:8}),old=rt.development(v);let latest=rt.development(v),rev=v;
 for(let i=0;i<30;i++){
  const prev=latest,base=prev.base,e=edit(100+i);rev=publish(p,p.stage(rev,[{id:e.id,implementation:e.implementation}]).candidate);
  rt.dispose(prev);assert.throws(()=>rt.run(prev,id(1),[5]),/unknown executable/);latest=rt.development(rev);assert.equal(latest.base,base);
  assert.equal(rt.run(old,id(1),[5]),6);assert.equal(rt.run(latest,id(1),[5]),6);assert.throws(()=>rt.dispose(prev),/unknown executable/);
 }
 assert.equal(rt.stats.slots,8);assert.equal(rt.stats.liveSlots,8);assert.equal(rt.stats.reusedRanges,30);rt.dispose(old);rt.dispose(latest);assert.equal(rt.stats.liveSlots,0);
});
test('bounded artifact cache eviction never invalidates live executables',()=>{
 const f=fixture(4,2),p=new ProofProject(f.nodes),v=publish(p,p.bootstrap),rt=new VerifiedWasmRuntime(p,{maxCacheEntries:1,maxSlots:8}),a=rt.development(v),b=rt.development(v);
 assert.equal(rt.stats.cacheEntries,1);assert.ok(rt.stats.cacheEvictions>0);
 for(const pin of [a,b])for(let i=0;i<4;i++)assert.equal(rt.run(pin,id(i),[5]),6);
 rt.dispose(a);rt.dispose(b);const r=rt.release(v);assert.equal(rt.run(r,id(1),[5]),6);rt.dispose(r);assert.throws(()=>rt.artifact(r),/unknown executable/);
});
