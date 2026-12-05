import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {ProofProject} from '../e005/project.mjs';import {verifySlice,verifyFlow,interpretSlice,REDUCE,CERT,FLOW_CERT,MAX_REWRITES} from './semantics.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';import {customFixture,weighted,mapped,combined} from './custom-fixture.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-custom-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
test('custom functional contracts require checked directed rewrite proof, not sample agreement',()=>{
 const f=customFixture(),n=f.nodes[0],certificate=f.certificates[0].certificate,dep=new Map();
 assert.throws(()=>verifySlice(n,dep,CERT),e=>e.code==='postcondition');assert.equal(verifySlice(n,dep,certificate),true);
 assert.throws(()=>verifySlice(n,dep,['slice-rewrite-v1',[{field:'step',path:[2],rule:'factor-left'}]]),e=>e.code==='certificate');
 assert.throws(()=>verifySlice(n,dep,['slice-rewrite-v1',[{field:'step',path:[0],rule:'normalize'}]]),e=>e.code==='certificate');
 assert.throws(()=>verifySlice(n,dep,['slice-rewrite-v1',[{field:'step',path:[2],rule:'distribute-left'}]]),e=>e.code==='postcondition');
 assert.throws(()=>verifySlice({...n,implementation:{...n.implementation,init:1}},dep,certificate),e=>e.code==='postcondition');
 assert.throws(()=>verifySlice({...n,contract:{maxLength:CAP,reference:{init:0,step:['load','item']}}},dep,CERT),e=>e.code==='contract');
 assert.throws(()=>verifySlice(n,dep,['slice-rewrite-v1',Array.from({length:MAX_REWRITES+1},()=>({field:'step',path:[],rule:'commute'}))]),e=>e.code==='certificate');
});
test('all supported local rewrite rules preserve actual total wrapping expressions on edge/random inputs',()=>{
 const a='acc',b='item',c='param',pairs=[
 ['commute',['xor',a,b],['xor',b,a]],
 ['associate-left',['add',a,['add',b,c]],['add',['add',a,b],c]],
 ['associate-right',['mul',['mul',a,b],c],['mul',a,['mul',b,c]]],
 ['distribute-left',['mul',a,['sub',b,c]],['sub',['mul',a,b],['mul',a,c]]],
 ['distribute-right',['mul',['add',a,b],c],['add',['mul',a,c],['mul',b,c]]],
 ['factor-left',['sub',['mul',a,b],['mul',a,c]],['mul',a,['sub',b,c]]],
 ['factor-right',['add',['mul',a,c],['mul',b,c]],['mul',['add',a,b],c]],
 ['sub-to-add',['sub',a,b],['add',a,['mul',-1,b]]],
 ['add-to-sub',['add',a,['mul',-1,b]],['sub',a,b]],
 ['if-swap-eq',['if',['eq',b,c],a,b],['if',['ne',b,c],b,a]],
 ['normalize',['add',['mul',a,1],['sub',b,b]],a]
 ];
 for(const [rule,left,right] of pairs){
  const n={interface:REDUCE,contract:{maxLength:CAP,reference:{init:-2147483648,step:right}},implementation:{init:-2147483648,step:left}},cert=['slice-rewrite-v1',[{field:'step',path:[],rule}]];
  assert.equal(verifySlice(n,new Map(),cert),true,rule);
  const ref={...n,implementation:n.contract.reference};
  for(const p of [-2147483648,-1,0,1,2147483647])for(const input of [[],[0,1,-1,2147483647,-2147483648],Array.from(data(100,123))]){
   assert.equal(interpretSlice(n,[input,p]),interpretSlice(ref,[input,p]),rule);
  }
 }
});
test('custom stage contract composition rejects swapped and substituted specifications',()=>{
 const f=customFixture(),n=f.nodes[2],d=new Map(f.nodes.slice(0,2).map(n=>[n.id,n]));
 assert.equal(verifyFlow(n,d,FLOW_CERT),true);
 assert.throws(()=>verifyFlow({...n,implementation:{stages:['weighted','custom-map']}},d,FLOW_CERT),e=>e.code==='postcondition');
 const altered=structuredClone(n);altered.contract.contracts[0].contract.reference.value='item';
 assert.throws(()=>verifyFlow(altered,d,FLOW_CERT),e=>e.code==='postcondition');
 const named={...n,contract:{maxLength:CAP,primitives:['add-param','weighted-sum']}};
 assert.throws(()=>verifyFlow(named,d,FLOW_CERT),e=>e.code==='postcondition');
});
for(const executable of ['typed-components','typed-shared-components'])test('custom proof and flow publish, execute, update and cold recover in '+executable,t=>{
 const r=root(t),f=customFixture(),p=new MerkleProject(r,{executable});
 const b=p.bootstrap(f.nodes,f.certificates);p.publish(b);const old=p.pin(),plan=p.componentArtifact(old,'custom-flow'),original=p.componentArtifact(old,'weighted');
 for(const n of [0,1,17,4096,CAP]){
  const a=data(n,123),arr=Array.from(a);
  for(const param of [-2147483648,-1,0,1,2147483647]){
   assert.equal(p.runTyped(old,'weighted',a,param),weighted(arr,param));assert.deepEqual(Array.from(p.runTyped(old,'custom-map',a,param)),mapped(arr,param));assert.equal(p.runTyped(old,'custom-flow',a,param),combined(arr,param));
   assert.equal(p.runInterpreter(old,'custom-flow',[arr,param]),combined(arr,param));
  }
 }
 const bad={id:'weighted',implementation:{init:0,step:0},certificate:[...CERT]};assert.throws(()=>p.stage(old,[bad]),e=>e.code==='postcondition');
 const replacement={id:'weighted',implementation:f.nodes[0].contract.reference,certificate:[...CERT]},c=p.stage(old,[replacement]),d=p.proposalDetails(c);
 assert.deepEqual(d.impact.verify,['weighted']);assert.deepEqual(d.impact.test,['custom-flow','weighted']);assert.deepEqual(d.executable,{compiled:1,linked:2,tested:16});
 const v=p.publish(c),pin=p.pin();assert.deepEqual(p.componentArtifact(pin,'custom-flow'),plan);assert.notEqual(p.componentArtifact(pin,'weighted').ref,original.ref);
 const a=data(1024,99);for(const q of [pin,old,pin])assert.equal(p.runTyped(q,'custom-flow',a,3),combined(Array.from(a),3));p.close();
 const q=new MerkleProject(r,{executable});t.after(()=>q.close());assert.equal(q.pin().root,v.root);assert.equal(q.runTyped(q.pin(),'custom-flow',a,3),combined(Array.from(a),3));q.rollback(1,2);assert.deepEqual(q.componentArtifact(q.pin(),'weighted'),original);q.audit();
});
test('independent tests reject a wrong reference contract even when implementation proves it',t=>{
 const f=customFixture(),n=f.nodes[0];n.tests=[{args:[[1,2],0],expected:99}];
 const p=new ProofProject([n],{typedMemory:true}),b=p.bootstrap;assert.equal(p.verify(b,n.id,f.certificates[0].certificate).status,'verified');assert.equal(p.test(b,n.id).status,'failed');assert.throws(()=>p.publish(b),/evidence missing/);
});
