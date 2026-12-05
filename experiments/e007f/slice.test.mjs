import test from 'node:test';import assert from 'node:assert/strict';import {CAP,emit,verify,interpret,instantiate} from './slice.mjs';import {checkTranslation} from './translation.mjs';import {tasks,data} from './tasks.mjs';
test('six independent data-processing oracles, randomized and edge inputs, exact executable checking',()=>{
 let checks=0;
 for(const t of tasks){const rt=instantiate(t.program,undefined,checkTranslation);for(const n of [0,1,2,31,256,1024,CAP])for(const seed of [1,123,999]){
  const a=data(n,seed);if(n>2){a[0]=-2147483648;a[1]=2147483647;a[2]=0;}const loaded=rt.load(a);
  for(const p of [-2147483648,-1,0,1,2147483647]){const e=t.oracle(a,p);assert.equal(interpret(t.program,a,p),e,t.id);assert.equal(rt.run(loaded,p),e,t.id);checks+=2;}
 }}assert.equal(checks,1260);
});
test('guard rejects out-of-range and negative raw guest length; memory is fixed',()=>{
 const b=emit(tasks[0].program),m=new WebAssembly.Instance(new WebAssembly.Module(b));for(const n of [-1,CAP+1,2147483647])assert.throws(()=>m.exports.run(n,0),WebAssembly.RuntimeError);
 assert.equal(m.exports.memory.buffer.byteLength,CAP*4);assert.throws(()=>m.exports.memory.grow(1),RangeError);
 const rt=instantiate(tasks[0].program,b,checkTranslation);assert.throws(()=>rt.load(new Int32Array(CAP+1)),/bounded/);assert.throws(()=>rt.run(-1,0),/invalid/);
});
test('invalid operations, types, budgets and writes rejected',()=>{
 for(const step of [['load','idx'],['store','item',0],['if','item',0,1],['eq','item',0],['add','acc',true],['add','acc','unknown']])assert.throws(()=>verify({init:0,step}));
 let x=0;for(let i=0;i<40;i++)x=['add',x,1];assert.throws(()=>verify({init:0,step:x}),/budget/);
 assert.throws(()=>verify({init:4294967295,step:0}));
});
test('engine-valid wrong translation rejected: wrong load address, opcode, guard and initial value',()=>{
 const p=tasks[0].program,b=emit(p);
 for(const [pattern,index,value] of [[[32,3,65,2,116,40,2,0],7,4],[[32,2,32,4,106,33,2],4,107],[[75,4,64,0,11],0,73],[[65,0,33,2],1,1]]){
  const pos=Buffer.from(b).indexOf(Buffer.from(pattern));assert.ok(pos>=0);const bad=b.slice();bad[pos+index]=value;assert.equal(WebAssembly.validate(bad),true);assert.throws(()=>checkTranslation(bad,p),/translation/);
 }
 assert.throws(()=>checkTranslation(emit(tasks[1].program),p),/translation/);
});
test('branch result may be bool inside another condition; short-circuit semantics',()=>{
 const p={init:0,step:['if',['if',['eq','item',0],['eq','param',1],['gt_s','item',0]],['add','acc',1],'acc']};
 const a=Int32Array.from([0,1,-1,0]);const rt=instantiate(p,undefined,checkTranslation);assert.equal(rt.run(rt.load(a),1),3);assert.equal(interpret(p,a,0),1);
});
