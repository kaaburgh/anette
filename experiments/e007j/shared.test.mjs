import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {CAP} from '../e007f/slice.mjs';import {tasks,data} from '../e007f/tasks.mjs';import {emitShared,checkShared} from './shared.mjs';import {REDUCE,MAP} from './semantics.mjs';import {fixture,sumEdit} from './fixtures.mjs';import {sharedFixture,oracles} from './shared-fixture.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-shared-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,executable='typed-shared-components'){const p=new MerkleProject(r,{executable}),f=sharedFixture();p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
test('all six reductions check and execute both fixed memory slots, including SIMD tails',()=>{
 for(const t of tasks){
  const node={interface:REDUCE,implementation:t.program},bytes=emitShared(node);assert.equal(checkShared(bytes,node),true);
  const memory=new WebAssembly.Memory({initial:8,maximum:8}),v=new Int32Array(memory.buffer),exports=new WebAssembly.Instance(new WebAssembly.Module(bytes),{host:{memory}}).exports;
  for(const slot of [0,1])for(const n of [0,1,15,16,17,31,4096,CAP]){
   v.fill(12345);const a=data(n,123);if(n>=3){a[0]=-2147483648;a[1]=2147483647;a[2]=0;}v.set(a,slot*CAP);
   for(const p of [-2147483648,-1,0,1,2147483647])assert.equal(exports['run'+slot](n,p),t.oracle(a,p),t.id+' slot '+slot);
   assert.deepEqual(v.subarray(slot*CAP,slot*CAP+n),a);assert.ok(v.subarray((1-slot)*CAP,(2-slot)*CAP).every(x=>x===12345));
  }
  for(const slot of [0,1])for(const n of [-1,CAP+1])assert.throws(()=>exports['run'+slot](n,0),WebAssembly.RuntimeError);
 }
});
test('map/filter writes only opposite initialized prefix, leaves input and untouched output unchanged',()=>{
 const nodes=fixture().nodes.filter(n=>n.interface.kind==='slice-map');
 nodes.push({interface:MAP,implementation:{keep:['lt_u','item','param'],value:['mul','item','item']}});
 const oracles=[(a,p)=>a.map(x=>(x+p)|0),(a,p)=>a.filter(x=>x>p),(a,p)=>a.filter(x=>(x>>>0)<(p>>>0)).map(x=>Math.imul(x,x))];
 for(const [i,node] of nodes.entries()){
  const b=emitShared(node);checkShared(b,node);const memory=new WebAssembly.Memory({initial:8,maximum:8}),v=new Int32Array(memory.buffer),exports=new WebAssembly.Instance(new WebAssembly.Module(b),{host:{memory}}).exports;
  for(const slot of [0,1])for(const n of [0,1,17,1024,CAP]){
   const input=data(n,123);v.fill(42);v.set(input,slot*CAP);const expected=oracles[i](input,7),out=exports['run'+slot](n,7),start=(1-slot)*CAP;
   assert.equal(out,expected.length);assert.deepEqual(v.subarray(start,start+out),expected);assert.deepEqual(v.subarray(slot*CAP,slot*CAP+n),input);assert.ok(v.subarray(start+out,start+CAP).every(x=>x===42));
  }
 }
});
test('valid engine binaries with wrong slot offsets or wrong import limits are rejected',()=>{
 const f=fixture(),map=f.nodes.find(n=>n.id==='map'),sum=f.nodes.find(n=>n.id==='sum'),b=emitShared(map),pos=b.indexOf(Buffer.from([54,2,128,128,16]));assert.ok(pos>=0);
 const bad=Buffer.from(b);bad[pos+4]=0;assert.equal(WebAssembly.validate(bad),true);assert.throws(()=>checkShared(bad,map),/shared translation/);
 const scalar=f.nodes.find(n=>n.id==='filter'),c=emitShared(scalar),idx=c.indexOf(Buffer.from([40,2,128,128,16]));assert.ok(idx>=0);const bad2=Buffer.from(c);bad2[idx+4]=0;assert.equal(WebAssembly.validate(bad2),true);assert.throws(()=>checkShared(bad2,scalar),/shared translation/);
 const d=emitShared(sum),at=d.indexOf(Buffer.from([253,0,4,128,128,16]));assert.ok(at>=0);const bad3=Buffer.from(d);bad3[at+5]=0;assert.equal(WebAssembly.validate(bad3),true);assert.throws(()=>checkShared(bad3,sum),/shared translation/);
 const mem=b.indexOf(Buffer.from([2,1,8,8]));assert.ok(mem>=0);const bad4=Buffer.from(b);bad4[mem+3]=9;assert.equal(WebAssembly.validate(bad4),true);assert.throws(()=>checkShared(bad4,map));
});
test('shared graph flow matches copy baseline, odd/even slots, repeated stages and independent oracle',t=>{
 const a=init(root(t)),b=init(root(t),'typed-components');t.after(()=>{a.close();b.close();});const x=a.pin(),y=b.pin();assert.equal(x.snapshot,y.snapshot);assert.notEqual(x.root,y.root);
 for(const n of [0,1,15,16,17,255,4096,CAP]){
  const input=data(n,123),original=input.slice();
  for(const param of [-1,0,1,2147483647])for(const [id,oracle] of Object.entries(oracles)){
   const expected=oracle(Array.from(input),param),actual=a.runTyped(x,id,input,param),baseline=b.runTyped(y,id,input,param);
   assert.deepEqual(actual,baseline);assert.deepEqual(actual instanceof Int32Array?Array.from(actual):actual,expected);
  }
  assert.deepEqual(input,original);
 }
 const out=a.runTyped(x,'double',new Int32Array([1,2]),7);a.runTyped(x,'double',new Int32Array([9,8,7]),100);assert.deepEqual(out,new Int32Array([15,16]));
});
test('shared arena survives incremental relink, old pins, reopen, rollback and policy isolation',t=>{
 const r=root(t),p=init(r),old=p.pin(),plan=p.componentArtifact(old,'process'),oldSum=p.componentArtifact(old,'sum'),c=p.stage(old,[sumEdit()]);
 const d=p.proposalDetails(c);assert.deepEqual(d.impact.test,['odd','process','sum']);assert.deepEqual(d.executable,{compiled:1,linked:3,tested:10});
 const v=p.publish(c),pin=p.pin();assert.deepEqual(p.componentArtifact(pin,'process'),plan);assert.notEqual(p.componentArtifact(pin,'sum').ref,oldSum.ref);
 const a=data(CAP,11);for(const q of [pin,old,pin,old])assert.equal(p.runTyped(q,'process',a,1),oracles.process(Array.from(a),1));
 p.close();assert.throws(()=>new MerkleProject(r,{executable:'typed-components'}),/policy\/version/);
 const q=new MerkleProject(r,{executable:'typed-shared-components'});t.after(()=>q.close());assert.equal(q.pin().root,v.root);assert.equal(q.runTyped(q.pin(),'odd',a,1),oracles.odd(Array.from(a),1));q.rollback(1,2);assert.deepEqual(q.componentArtifact(q.pin(),'sum'),oldSum);q.audit();
});
