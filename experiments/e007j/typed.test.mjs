import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {ProofProject} from '../e005/project.mjs';import {AgentSession} from '../e004h4/agent-api.mjs';import {fixture as affine} from '../e006/fixtures.mjs';import {fixture,sumEdit,sumOracle,countOracle,mapOracle,filterOracle} from './fixtures.mjs';import {CERT,verifySlice,REDUCE,MAP} from './semantics.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-typed-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r){const p=new MerkleProject(r,{executable:'typed-components'}),a=affine(2),f=fixture();p.publish(p.bootstrap([...a.nodes,...f.nodes],[...a.certificates,...f.certificates]));return p;}
test('mixed affine + bounded slices: actual SIMD, scalar/map output and independent oracle checks',t=>{
 const p=init(root(t));t.after(()=>p.close());const pin=p.pin();assert.equal(p.run(pin,'f000001',[5]),6);
 for(const n of [0,1,15,16,17,255,4096,CAP]){
  const a=Array.from(data(n,123));if(n>=3){a[0]=-2147483648;a[1]=2147483647;a[2]=0;}const before=a.slice();
  for(const param of [-2147483648,-1,0,1,2147483647])for(const [id,oracle] of [['sum',sumOracle],['count',countOracle],['map',mapOracle],['filter',filterOracle]]){
   const expected=oracle(a,param);assert.deepEqual(p.run(pin,id,[a,param]),expected);assert.deepEqual(p.runInterpreter(pin,id,[a,param]),expected);
  }
  assert.deepEqual(a,before);
 }
 assert.throws(()=>p.run(pin,'sum',[Array(CAP+1).fill(0),0]),e=>e.code==='precondition');assert.throws(()=>p.run(pin,'sum',[[1,2.1],0]),e=>e.code==='precondition');
 const output=p.run(pin,'map',[[1,2],3]);output[0]=999;assert.deepEqual(p.run(pin,'map',[[1,2],3]),[4,5]);assert.deepEqual(p.run(pin,'filter',[[1,2],100]),[]);
});
test('functional checker accepts sound rewrites, rejects wrong behavior despite passing selected examples',()=>{
 const f=fixture(),n=f.nodes[0];assert.equal(verifySlice({...n,implementation:sumEdit().implementation},new Map(),CERT),true);
 assert.throws(()=>verifySlice({...n,implementation:{init:0,step:['sub','acc','item']}},new Map(),CERT),e=>e.code==='postcondition');
 assert.throws(()=>verifySlice(n,new Map(),['wrong']),e=>e.code==='certificate');assert.throws(()=>verifySlice(n,new Map([['x',{}]]),CERT),e=>e.code==='dependency');
 const map=f.nodes.find(n=>n.id==='map');assert.throws(()=>verifySlice({...map,implementation:{keep:['eq',0,0],value:'acc'}},new Map(),CERT),e=>e.code==='slice_type');
 assert.throws(()=>verifySlice({...n,interface:{...REDUCE,result:'owned-i32-slice'}},new Map(),CERT),e=>e.code==='interface');
 const old=new ProofProject([n]);assert.throws(()=>old.verify(old.bootstrap,n.id,CERT));
});
test('actual gate switches SIMD to scalar on equivalent edit; pinning, restart and rollback',t=>{
 const r=root(t),p=init(r),old=p.pin(),a=p.componentArtifact(old,'sum'),map=p.componentArtifact(old,'map'),c=p.stage(old,[sumEdit()]);
 assert.deepEqual(p.proposalDetails(c).executable,{compiled:1,linked:1,tested:4});assert.equal(p.head(),1);
 const v=p.publish(c),pin=p.pin(),b=p.componentArtifact(pin,'sum');assert.notEqual(a.ref,b.ref);assert.ok(!a.bytes.equals(b.bytes));assert.equal(p.componentArtifact(pin,'map').ref,map.ref);
 for(const q of [old,pin])assert.equal(p.run(q,'sum',[[2147483647,2],0]),-2147483647);
 p.close();assert.throws(()=>new MerkleProject(r,{executable:'components'}),/policy\/version/);
 const q=new MerkleProject(r,{executable:'typed-components'});t.after(()=>q.close());assert.equal(q.pin().root,v.root);assert.deepEqual(q.componentArtifact(q.pin(),'sum'),b);
 q.rollback(1,2);assert.deepEqual(q.componentArtifact(q.pin(),'sum'),a);assert.equal(q.run(q.pin(),'sum',[[1,2,3],0]),6);q.audit();
});
test('default typed API is proposal-only and uses actual executable for slice run',t=>{
 const p=init(root(t));t.after(()=>p.close());const api=new AgentSession(p);
 const call=(method,params)=>api.dispatch({id:1,method,params});
 assert.equal(call('context',{symbol:'sum'}).result.payload.schema,'anette-slice-context-v1');assert.equal(call('run',{symbol:'sum',args:[[1,2,3],0]}).result.value,6);
 const bad=call('propose',{baseGeneration:1,edits:[{...sumEdit(),implementation:{init:0,step:0}}]});assert.equal(bad.error.code,'postcondition');
 const proposal=call('propose',{baseGeneration:1,edits:[sumEdit()]}).result;assert.ok(proposal);assert.equal(proposal.executable.compiled,1);assert.equal(call('publish',{proposal:proposal.proposal,expectedGeneration:1}).error.code,'forbidden');api.publishApproved(proposal.proposal,1);
 assert.equal(p.head(),2);assert.equal(call('run',{symbol:'map',args:[[1,2,3],1]}).result.value.length,3);
});
test('typed graph bounds memory components and prevents requirement reinterpretation',()=>{
 const f=fixture(),nodes=Array.from({length:65},(_,i)=>({...f.nodes[0],id:'f'+i}));assert.throws(()=>new ProofProject(nodes,{typedMemory:true}),/budget/);
 const p=new ProofProject(f.nodes,{typedMemory:true}),b=p.bootstrap;for(const c of f.certificates)p.verify(b,c.id,c.certificate);for(const n of f.nodes)assert.equal(p.test(b,n.id).status,'passed');const v=p.publish(b);
 assert.throws(()=>p.reviseRequirements(v,[{id:'sum',patch:{contract:{primitive:'max',maxLength:CAP}}}]),/fixed requirements/);
});
test('invalid functional contract cannot publish; independent acceptance example catches wrong intent',t=>{
 const r=root(t),p=new MerkleProject(r,{executable:'typed-components'});t.after(()=>p.close());const f=fixture();f.nodes[0].tests=[{args:[[1,2],0],expected:4}];
 assert.throws(()=>p.bootstrap(f.nodes,f.certificates),/independent test failed/);assert.equal(p.head(),0);assert.equal(p.storage().objects,0);
});
