import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,sumEdit,sumOracle,mapOracle,filterOracle} from './fixtures.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';import {FLOW_CERT} from './semantics.mjs';
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-buffer-')),p=new MerkleProject(root,{executable:'typed-components'}),f=fixture(),oracle=(a,p)=>sumOracle(filterOracle(mapOracle(a,p),p),p);
 const n={id:'process',interface:{kind:'slice-flow',input:'readonly-i32-slice',parameter:'i32',result:'i32'},contract:{primitives:['add-param','filter-gt','sum'],maxLength:CAP},implementation:{stages:['map','filter','sum']},dependencies:['map','filter','sum'].map(id=>({id,assumption:'contract'})),tests:[{args:[[1,-2,3],0],expected:4}]};
 p.publish(p.bootstrap([...f.nodes,n],[...f.certificates,{id:n.id,certificate:[...FLOW_CERT]}]));t.after(()=>{p.close();fs.rmSync(root,{recursive:true,force:true});});return {p,oracle};
}
test('borrowed typed input uses exact view range; returned typed arrays are owned and non-aliasing',t=>{
 const {p,oracle}=setup(t),pin=p.pin(),backing=data(CAP,123),input=backing.subarray(5,CAP-5),before=backing.slice();
 for(const x of [-2147483648,-1,0,1,2147483647]){
  const a=Array.from(input);
  assert.equal(p.runTyped(pin,'sum',input,x),sumOracle(a,x));
  assert.equal(p.runTyped(pin,'process',input,x),oracle(a,x));
  const result=p.runTyped(pin,'map',input,x);assert.ok(result instanceof Int32Array);assert.deepEqual(Array.from(result),mapOracle(a,x));assert.notEqual(result.buffer,input.buffer);
  const expected=result.slice();p.runTyped(pin,'map',new Int32Array([1,2]),7);assert.deepEqual(result,expected);result[0]^=123;assert.deepEqual(Array.from(p.runTyped(pin,'map',input,x)),mapOracle(a,x));
 }
 assert.deepEqual(backing,before);assert.equal(p.runTyped(pin,'sum',new Int32Array(),0),0);
});
test('reject shared, detached, oversized, non-i32 and forged typed inputs',t=>{
 const {p}=setup(t),pin=p.pin(),detached=new Int32Array([1]);structuredClone(detached.buffer,{transfer:[detached.buffer]});
 for(const a of [new Int32Array(new SharedArrayBuffer(4)),detached,new Int32Array(CAP+1),new Uint32Array([1]),[1],null])assert.throws(()=>p.runTyped(pin,'sum',a,0),e=>e.code==='precondition');
 assert.throws(()=>p.runTyped(pin,'sum',new Int32Array([1]),0.5),e=>e.code==='precondition');assert.throws(()=>p.runTyped({...pin},'sum',new Int32Array([1]),0),/unknown pinned/);
});
test('old and new typed pins retain equivalent actual behavior without exposing guest memory',t=>{
 const {p,oracle}=setup(t),old=p.pin(),input=data(257,99),expected=oracle(Array.from(input),7),c=p.stage(old,[sumEdit()]);
 p.publish(c);const pin=p.pin();assert.equal(p.runTyped(old,'process',input,7),expected);assert.equal(p.runTyped(pin,'process',input,7),expected);assert.deepEqual(p.run(pin,'map',[Array.from(input),7]),Array.from(p.runTyped(pin,'map',input,7)));
});
