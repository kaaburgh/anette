import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {sharedFixture,oracles} from './shared-fixture.mjs';import {sumEdit} from './fixtures.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';import {emitFused,checkFused,prepareFused} from './fused.mjs';
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-fused-')),p=new MerkleProject(root,{executable:'typed-shared-components'}),f=sharedFixture();p.publish(p.bootstrap(f.nodes,f.certificates));t.after(()=>{p.close();fs.rmSync(root,{recursive:true,force:true});});return p;}
test('verified fused SIMD exact wrapping/filter semantics, every tail and full capacity',t=>{
 const p=setup(t),pin=p.pin();
 for(const id of ['odd','process']){
  const fused=prepareFused(p,pin,id);
  for(const n of [...Array.from({length:34},(_,i)=>i),...Array.from({length:17},(_,i)=>CAP-i),4095,4096,4097]){
   const a=data(n,123);if(n>=3){a[0]=-2147483648;a[1]=2147483647;a[2]=0;}
   for(const param of [-2147483648,-1,0,1,2147483647]){const e=oracles[id](Array.from(a),param);assert.equal(fused.run(a,param),e);assert.equal(p.runTyped(pin,id,a,param),e);}
  }
 }
 assert.throws(()=>prepareFused(p,pin,'double'),/unsupported fused flow/);assert.throws(()=>prepareFused(p,{...pin},'odd'),/unknown pinned/);
});
test('independent validator rejects valid wrong compare, mask and wrong flow identity',t=>{
 const p=setup(t),pin=p.pin(),read=id=>p.inspect(pin,id).node,node=read('process'),b=emitFused(node,read);
 for(const [pattern,index,value] of [[[253,59],1,58],[[253,78],1,80],[[253,0,4,16],3,20]]){
  const pos=b.indexOf(Buffer.from(pattern));assert.ok(pos>=0);const x=Buffer.from(b);x[pos+index]=value;assert.equal(WebAssembly.validate(x),true);assert.throws(()=>checkFused(x,node,read));
 }
 assert.throws(()=>checkFused(b,read('odd'),read));
});
test('equivalent callee update preserves fused bytes and old execution because contract unchanged',t=>{
 const p=setup(t),old=p.pin(),a=prepareFused(p,old,'process');p.publish(p.stage(old,[sumEdit()]));const pin=p.pin(),b=prepareFused(p,pin,'process'),input=data(CAP,99);
 assert.deepEqual(a.artifact(),b.artifact());assert.equal(a.run(input,17),b.run(input,17));assert.equal(b.run(input,17),p.runTyped(pin,'process',input,17));
});
