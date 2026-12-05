import test from 'node:test';import assert from 'node:assert/strict';import {CAP,instantiate} from './slice.mjs';import {tasks,data} from './tasks.mjs';import {emitSimd,checkSimd,recognize} from './simd.mjs';
test('SIMD sum/count agree with independent oracles on every tail length and boundaries',()=>{
 for(const t of tasks.filter(t=>['sum','count'].includes(t.id))){
  const rt=instantiate(t.program,emitSimd(t.program),checkSimd);
  for(const n of [...Array.from({length:34},(_,i)=>i),...Array.from({length:34},(_,i)=>CAP-i),4095,4096,4097]){
   const a=data(n,7);if(n>=3){a[0]=-2147483648;a[1]=2147483647;a[2]=0;}
   rt.load(a);
   for(const p of [-2147483648,-1,0,1,2147483647])assert.equal(rt.run(n,p),t.oracle(a,p),t.id+' length '+n);
  }
  for(const n of [-1,CAP+1])assert.throws(()=>rt.raw(n,0),WebAssembly.RuntimeError);
 }
});
test('non-associative and unrecognized reductions never silently vectorized',()=>{
 for(const t of tasks.filter(t=>!['sum','count'].includes(t.id))){assert.equal(recognize(t.program),null);assert.throws(()=>emitSimd(t.program),/unsupported/);}
 const p={init:1,step:tasks[0].program.step};assert.equal(recognize(p),null);
 assert.throws(()=>checkSimd(emitSimd(tasks[0].program),tasks[1].program),/translation/);
});
test('engine-valid wrong vector stride, load offset, lane or arithmetic rejected',()=>{
 const p=tasks[0].program,b=emitSimd(p);
 for(const [pattern,index,value] of [[[32,3,65,16,106,32,0,75],3,4],[[253,0,4,16],3,20],[[253,27,3],2,2],[[253,174,1],1,177]]){
  const pos=Buffer.from(b).indexOf(Buffer.from(pattern));assert.ok(pos>=0);const changed=b.slice();changed[pos+index]=value;assert.equal(WebAssembly.validate(changed),true);assert.throws(()=>checkSimd(changed,p),/translation/);
 }
});
