import test from 'node:test';import assert from 'node:assert/strict';import {ProofProject} from '../e005/project.mjs';import {VerifiedWasmRuntime} from './wasm.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
function publish(p,c){for(const k of p.pending(c).verify)p.verify(c,k,p.derive(c,k));for(const k of p.pending(c).test)assert.equal(p.test(c,k).status,'passed');return p.publish(c);}
test('verified executable lowering, dynamic calls and old snapshot pinning',()=>{
 const f=fixture(20,5),p=new ProofProject(f.nodes),v1=publish(p,p.bootstrap),rt=new VerifiedWasmRuntime(p),d1=rt.development(v1),r1=rt.release(v1);
 const stats=rt.stats,change=edit(100,0),staged=p.stage(v1,[{id:change.id,implementation:change.implementation}]),v2=publish(p,staged.candidate),d2=rt.development(v2),r2=rt.release(v2);
 assert.equal(rt.stats.developmentCompiles,stats.developmentCompiles+1);assert.equal(rt.stats.developmentHits,stats.developmentHits+19);
 assert.notEqual(rt.inspect(d1,id(0)).digest,rt.inspect(d2,id(0)).digest);assert.equal(rt.inspect(d1,id(1)).digest,rt.inspect(d2,id(1)).digest);
 assert.notEqual(rt.inspect(d1,id(1)).slot,rt.inspect(d2,id(1)).slot);assert.notEqual(r1.digest,r2.digest);
 for(let i=0;i<20;i++)for(let x=0;x<=100;x++){assert.equal(rt.run(d1,id(i),[x]),p.run(v1,id(i),[x]));assert.equal(rt.run(d2,id(i),[x]),p.run(v2,id(i),[x]));assert.equal(rt.run(r1,id(i),[x]),x+1);assert.equal(rt.run(r2,id(i),[x]),x+1);}
 assert.equal(WebAssembly.validate(rt.artifact(r2)),true);const raw=rt.artifact(r2);raw[0]=255;assert.equal(WebAssembly.validate(rt.artifact(r2)),true);
 assert.throws(()=>rt.run(d2,id(0),[101]),e=>e.code==='precondition');assert.throws(()=>rt.run({...d2},id(0),[5]),/unknown executable/);
 assert.throws(()=>rt.development(staged.candidate),/unknown published/);
});
test('signed boundaries, zero/one/two-argument nested calls, subtraction and negative scaling',()=>{
 const nodes=[
  {id:'zero',interface:{params:0,result:'i32'},contract:{inputs:[],affine:['-2147483648'],output:[-2147483648,-2147483648]},implementation:{ops:[{op:'const',value:-2147483648}],result:0},tests:[{args:[],expected:-2147483648}],dependencies:[]},
  {id:'diff',interface:{params:2,result:'i32'},contract:{inputs:[[-100,100],[-100,100]],affine:['0','1','-1'],output:[-200,200]},implementation:{ops:[{op:'sub',args:[0,1]}],result:2},tests:[{args:[-100,100],expected:-200}],dependencies:[]},
  {id:'neg',interface:{params:1,result:'i32'},contract:{inputs:[[-200,200]],affine:['0','-3'],output:[-600,600]},implementation:{ops:[{op:'scale',arg:0,factor:-3}],result:1},tests:[{args:[-200],expected:600}],dependencies:[]},
  {id:'main',interface:{params:2,result:'i32'},contract:{inputs:[[-100,100],[-100,100]],affine:['0','-3','3'],output:[-600,600]},implementation:{ops:[{op:'call',callee:'zero',args:[]},{op:'sub',args:[2,2]},{op:'call',callee:'diff',args:[0,1]},{op:'call',callee:'neg',args:[4]},{op:'add',args:[3,5]}],result:6},tests:[{args:[-100,100],expected:600}],dependencies:[{id:'zero',assumption:'contract'},{id:'diff',assumption:'contract'},{id:'neg',assumption:'contract'}]}
 ];
 const p=new ProofProject(nodes),v=publish(p,p.bootstrap),rt=new VerifiedWasmRuntime(p),d=rt.development(v),r=rt.release(v);
 for(const a of [-100,-1,0,1,100])for(const b of [-100,-1,0,1,100])for(const pin of [d,r])assert.equal(rt.run(pin,'main',[a,b]),p.run(v,'main',[a,b]));
 for(const pin of [d,r])assert.equal(rt.run(pin,'zero',[]),-2147483648);
});
test('no arbitrary candidate, table slot budget, invalid revision rejected',()=>{
 const f=fixture(2),p=new ProofProject(f.nodes),rt=new VerifiedWasmRuntime(p,{maxSlots:2});
 assert.throws(()=>rt.release(p.bootstrap),/unknown published/);const v=publish(p,p.bootstrap),d=rt.development(v);
 assert.throws(()=>rt.development(v),RangeError);assert.equal(rt.run(d,id(1),[5]),6);assert.throws(()=>rt.artifact(d),/release artifact/);
});
