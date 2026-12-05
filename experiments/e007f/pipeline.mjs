// Read-only input + exclusive disjoint output prefix; bounded stable filter/map.
import {CAP,verify,expressionBytes} from './slice.mjs';
import {Reader,checkExpression} from './translation.mjs';
const OFFSET=CAP*4;
const i32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
function noAcc(x){if(x==='acc')throw Error('map/filter cannot depend on accumulator');if(Array.isArray(x))for(const child of x.slice(1))noAcc(child);}
export function verifyPipeline(p){
 if(!p||Object.getPrototypeOf(p)!==Object.prototype||Object.keys(p).sort().join(',')!=='keep,value')throw Error('expected keep and value');
 // The wrapped if requires a boolean predicate, and both expressions are independently bounded.
 verify({init:0,step:['if',p.keep,1,0]});verify({init:0,step:p.value});noAcc(p.keep);noAcc(p.value);
 return {input:'borrowed-readonly',output:'exclusive-write',capacity:CAP};
}
function u(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function s(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const sec=(i,a)=>[i,...u(a.length),...a],name=x=>[x.length,...Buffer.from(x)],get=i=>[0x20,i],set=i=>[0x21,i],con=x=>[0x41,...s(x)];
export function emitPipeline(p){
 verifyPipeline(p);
 // locals: out=2, idx=3, item=4. Invariant 0<=out<=idx<n<=CAP before store.
 const body=[1,3,127,...get(0),...con(CAP),75,4,64,0,11,
 ...con(0),...set(2),...con(0),...set(3),
 2,64,3,64,...get(3),...get(0),79,13,1,
 ...get(3),...con(2),116,40,2,0,...set(4),
 ...expressionBytes(p.keep),4,64,
 ...get(2),...con(2),116,...expressionBytes(p.value),54,2,...u(OFFSET),
 ...get(2),...con(1),106,...set(2),11,
 ...get(3),...con(1),106,...set(3),12,0,11,11,...get(2),11];
 return Uint8Array.from([0,97,115,109,1,0,0,0,...sec(1,[1,96,2,127,127,1,127]),...sec(3,[1,0]),...sec(5,[1,1,8,8]),...sec(7,[2,...name('memory'),2,0,...name('run'),0,0]),...sec(10,[1,...u(body.length),...body])]);
}
export function checkPipeline(bytes,p){
 verifyPipeline(p);const r=new Reader(bytes);r.exact(0,97,115,109,1,0,0,0);
 let q=r.section(1);q.exact(1,96,2,127,127,1,127);q.end();q=r.section(3);q.exact(1,0);q.end();q=r.section(5);q.exact(1,1,8,8);q.end();
 q=r.section(7);q.exact(2);q.name('memory');q.exact(2,0);q.name('run');q.exact(0,0);q.end();q=r.section(10);q.exact(1);const b=q.sub();q.end();r.end();
 const get=i=>b.exact(32,i),set=i=>b.exact(33,i),con=x=>{b.exact(65);if(b.signed()!==x)throw Error('translation: constant');};
 b.exact(1,3,127);get(0);con(CAP);b.exact(75,4,64,0,11);
 con(0);set(2);con(0);set(3);b.exact(2,64,3,64);get(3);get(0);b.exact(79,13,1);
 get(3);con(2);b.exact(116,40,2,0);set(4);checkExpression(b,p.keep);b.exact(4,64);
 get(2);con(2);b.exact(116);checkExpression(b,p.value);b.exact(54,2);if(b.uint()!==OFFSET)throw Error('translation: wrong output region');
 get(2);con(1);b.exact(106);set(2);b.exact(11);get(3);con(1);b.exact(106);set(3);b.exact(12,0,11,11);get(2);b.exact(11);b.end();
 if(!WebAssembly.validate(bytes))throw Error('translation: engine rejected');return true;
}
export function createPipeline(p,binary){
 const b=binary===undefined?emitPipeline(p):Uint8Array.from(binary);checkPipeline(b,p);
 const instance=new WebAssembly.Instance(new WebAssembly.Module(b)),view=new DataView(instance.exports.memory.buffer);
 // Synchronous private memory; expose copied output only, not a mutable borrowed view.
 return Object.freeze({run(input,param){
  if(!(input instanceof Int32Array)||input.length>CAP||!i32(param))throw Error('invalid pipeline input');
  for(let i=0;i<input.length;i++)view.setInt32(i*4,input[i],true);
  const n=instance.exports.run(input.length,param);if(n<0||n>input.length)throw Error('invalid output length');
  return Int32Array.from({length:n},(_,i)=>view.getInt32(OFFSET+4*i,true));
 }});
}
