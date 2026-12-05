import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,sumEdit,sumOracle,mapOracle,filterOracle} from './fixtures.mjs';import {FLOW_CERT,CERT,verifyFlow,emitFlow,checkFlow} from './semantics.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-flow-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function flow(id,stages,primitives,result,oracle){return {id,interface:{kind:'slice-flow',input:'readonly-i32-slice',parameter:'i32',result},contract:{primitives,maxLength:CAP},implementation:{stages},dependencies:[...new Set(stages)].map(id=>({id,assumption:'contract'})),tests:[[],[1,-2,3],[2147483647,0,-2147483648,1]].map(a=>({args:[a,1],expected:oracle(a,1)}))};}
const oracle=(a,p)=>sumOracle(filterOracle(mapOracle(a,p),p),p);
function full(){const f=fixture(),nodes=[...f.nodes,flow('process',['map','filter','sum'],['add-param','filter-gt','sum'],'i32',oracle),flow('filtered',['map','filter'],['add-param','filter-gt'],'owned-i32-slice',(a,p)=>filterOracle(mapOracle(a,p),p)),flow('double',['map','map'],['add-param','add-param'],'owned-i32-slice',(a,p)=>mapOracle(mapOracle(a,p),p))];return {nodes,certificates:[...f.certificates,...nodes.slice(f.nodes.length).map(n=>({id:n.id,certificate:[...FLOW_CERT]}))]};}
test('bounded flow composition across independently verified memory components, order and repeated stages',t=>{
 const p=new MerkleProject(root(t),{executable:'typed-components'}),f=full();t.after(()=>p.close());p.publish(p.bootstrap(f.nodes,f.certificates));const pin=p.pin();
 for(const n of [0,1,16,31,4096,CAP]){
  const a=Array.from(data(n,123)),before=a.slice();for(const param of [-1,0,1,2147483647]){
   assert.equal(p.run(pin,'process',[a,param]),oracle(a,param));assert.equal(p.runInterpreter(pin,'process',[a,param]),oracle(a,param));
   assert.deepEqual(p.run(pin,'filtered',[a,param]),filterOracle(mapOracle(a,param),param));assert.deepEqual(p.run(pin,'double',[a,param]),mapOracle(mapOracle(a,param),param));
  }assert.deepEqual(a,before);
 }
});
test('functional flow checker rejects mismatched order, non-array intermediate and undeclared stages',()=>{
 const f=full(),n=f.nodes.find(n=>n.id==='process'),deps=new Map(f.nodes.filter(n=>['map','filter','sum'].includes(n.id)).map(n=>[n.id,n]));
 assert.equal(verifyFlow(n,deps,FLOW_CERT),true);
 assert.throws(()=>verifyFlow({...n,implementation:{stages:['filter','map','sum']}},deps,FLOW_CERT),e=>e.code==='postcondition');
 assert.throws(()=>verifyFlow({...n,implementation:{stages:['map','sum','filter']},contract:{...n.contract,primitives:['add-param','sum','filter-gt']}},deps,FLOW_CERT),e=>e.code==='type');
 assert.throws(()=>verifyFlow(n,new Map([['map',deps.get('map')]]),FLOW_CERT),e=>e.code==='dependency');
 assert.throws(()=>verifyFlow(n,new Map([...deps,['count',f.nodes.find(n=>n.id==='count')]]),FLOW_CERT),e=>e.code==='dependency');
 assert.throws(()=>verifyFlow(n,deps,CERT),e=>e.code==='certificate');
 const b=emitFlow(n),wrong=Buffer.from(b);wrong[7]=120;assert.throws(()=>checkFlow(wrong,n,id=>deps.get(id)),/flow translation/);assert.throws(()=>checkFlow(Buffer.concat([b,Buffer.from([0])]),n,id=>deps.get(id)),/trailing/);
});
test('changed slice relinks its flow but reuses checked plan; old pin, cold reopen and rollback',t=>{
 const r=root(t),p=new MerkleProject(r,{executable:'typed-components'}),f=full();p.publish(p.bootstrap(f.nodes,f.certificates));const old=p.pin(),plan=p.componentArtifact(old,'process'),sum=p.componentArtifact(old,'sum'),c=p.stage(old,[sumEdit()]);
 const d=p.proposalDetails(c);assert.deepEqual(d.impact.codegen,['sum']);assert.deepEqual(d.impact.verify,['sum']);assert.deepEqual(d.impact.test,['process','sum']);assert.deepEqual(d.executable,{compiled:1,linked:2,tested:7});
 const v=p.publish(c),pin=p.pin();assert.deepEqual(p.componentArtifact(pin,'process'),plan);assert.notEqual(p.componentArtifact(pin,'sum').ref,sum.ref);assert.equal(p.run(old,'process',[[1,2,-1],1]),5);assert.equal(p.run(pin,'process',[[1,2,-1],1]),5);p.close();
 const q=new MerkleProject(r,{executable:'typed-components'});t.after(()=>q.close());assert.equal(q.pin().root,v.root);assert.deepEqual(q.componentArtifact(q.pin(),'process'),plan);assert.equal(q.run(q.pin(),'process',[[1,2,-1],1]),5);q.rollback(1,2);assert.deepEqual(q.componentArtifact(q.pin(),'sum'),sum);q.audit();
});
