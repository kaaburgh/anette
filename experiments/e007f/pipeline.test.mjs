import test from 'node:test';import assert from 'node:assert/strict';import {CAP,instantiate} from './slice.mjs';import {checkTranslation} from './translation.mjs';import {emitPipeline,checkPipeline,createPipeline,verifyPipeline} from './pipeline.mjs';import {data,tasks} from './tasks.mjs';
const cases=[
 {keep:['eq',0,0],value:['add','item','param'],oracle:(a,p)=>Array.from(a,x=>(x+p)|0)},
 {keep:['gt_s','item','param'],value:'item',oracle:(a,p)=>Array.from(a).filter(x=>x>p)},
 {keep:['lt_u','item','param'],value:['mul','item','item'],oracle:(a,p)=>Array.from(a).filter(x=>(x>>>0)<(p>>>0)).map(x=>Math.imul(x,x))},
 {keep:['eq',0,1],value:'item',oracle:()=>[]}
];
test('map and stable filter preserve ordering, exact output prefix and original input',()=>{
 for(const {oracle,...p} of cases){const run=createPipeline(p);for(const n of [0,1,31,1024,CAP])for(const param of [-2147483648,-1,0,1,2147483647]){
  const a=data(n,123),original=a.slice(),result=run.run(a,param);assert.deepEqual(Array.from(result),oracle(a,param));assert.deepEqual(a,original);
  const empty=run.run(new Int32Array(0),param);assert.equal(empty.length,0);assert.deepEqual(Array.from(result),oracle(a,param));
 }}
});
test('raw guest writes only disjoint output region, guard traps invalid length',()=>{
 const {oracle,...p}=cases[0],b=emitPipeline(p),{memory,run}=new WebAssembly.Instance(new WebAssembly.Module(b)).exports;
 const a=new Int32Array(memory.buffer,0,CAP),out=new Int32Array(memory.buffer,CAP*4,CAP);a.set(data(CAP,99));const before=a.slice();out.fill(42);
 assert.equal(run(CAP,5),CAP);assert.deepEqual(a,before);assert.equal(out[CAP-1],(a[CAP-1]+5)|0);
 out.fill(42);assert.equal(run(3,5),3);assert.equal(out[3],42);assert.equal(out[CAP-1],42);
 for(const n of [-1,CAP+1])assert.throws(()=>run(n,0),WebAssembly.RuntimeError);assert.throws(()=>memory.grow(1),RangeError);
});
test('translation rejects valid Wasm with store redirected to input or incorrect output-count increment',()=>{
 const {oracle,...p}=cases[0],b=emitPipeline(p);
 const offset=Buffer.from(b).indexOf(Buffer.from([54,2,128,128,16]));assert.ok(offset>=0);
 const wrong=b.slice();wrong[offset+4]=0;assert.equal(WebAssembly.validate(wrong),true);assert.throws(()=>checkPipeline(wrong,p),/translation/);
 const increment=Buffer.from(b).indexOf(Buffer.from([32,2,65,1,106,33,2]));assert.ok(increment>=0);const bad=b.slice();bad[increment+3]=2;assert.equal(WebAssembly.validate(bad),true);assert.throws(()=>checkPipeline(bad,p),/translation/);
});
test('reject invalid ownership/effect or type expressions',()=>{
 for(const p of [{keep:'item',value:'item'},{keep:['eq',0,0],value:['eq',1,1]},{keep:['eq','acc',0],value:'item'},{keep:['eq',0,0],value:['store','idx','item']}])assert.throws(()=>verifyPipeline(p));
});
test('map/filter output composes with independently checked reduction',()=>{
 const p={keep:['gt_s','item','param'],value:['mul','item',3]},map=createPipeline(p),reduce=instantiate(tasks[0].program,undefined,checkTranslation),a=data(4096,7),out=map.run(a,5);
 assert.equal(reduce.run(reduce.load(out),0),a.filter(x=>x>5).reduce((s,x)=>(s+Math.imul(x,3))|0,0));
});
