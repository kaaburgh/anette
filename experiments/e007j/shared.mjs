// Private two-slot arena, no inter-component copying. Each checked module has two
// entry points with statically fixed input/output addresses, not arbitrary pointers.
import {CAP,verify,expressionBytes} from '../e007f/slice.mjs';
import {verifyPipeline} from '../e007f/pipeline.mjs';
import {recognize} from '../e007f/simd.mjs';
import {Reader,checkExpression} from '../e007f/translation.mjs';
import {sliceArgs,i32} from './semantics.mjs';
export const SHARED_BACKEND='wasm-typed-shared-components-v2';
const STRIDE=CAP*4,LE=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
function u(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function s(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const sec=(i,a)=>[i,...u(a.length),...a],name=x=>[x.length,...Buffer.from(x)],get=i=>[32,i],set=i=>[33,i],con=x=>[65,...s(x)],v=(op,...args)=>[253,...u(op),...args];
function scalarBody(node,slot){
 const p=node.implementation,map=node.interface.kind==='slice-map',input=slot*STRIDE,output=(1-slot)*STRIDE;
 const b=[1,3,127,...get(0),...con(CAP),75,4,64,0,11,
 ...con(map?0:p.init),...set(2),...con(0),...set(3),
 2,64,3,64,...get(3),...get(0),79,13,1,
 ...get(3),...con(2),116,40,2,...u(input),...set(4)];
 if(map)b.push(...expressionBytes(p.keep),4,64,...get(2),...con(2),116,...expressionBytes(p.value),54,2,...u(output),...get(2),...con(1),106,...set(2),11);
 else b.push(...expressionBytes(p.step),...set(2));
 b.push(...get(3),...con(1),106,...set(3),12,0,11,11,...get(2),11);return b;
}
function simdBody(slot,kind){
 const input=slot*STRIDE,b=[2,2,127,5,123,...get(0),...con(CAP),75,4,64,0,11,
 ...get(1),...v(17),...set(8),2,64,3,64,...get(3),...con(16),106,...get(0),75,13,1];
 for(let i=0;i<4;i++){
  b.push(...get(4+i),...get(3),...con(2),116,...v(0,4,...u(input+i*16)));
  if(kind==='count')b.push(...get(8),...v(59),...v(177));else b.push(...v(174));b.push(...set(4+i));
 }
 b.push(...get(3),...con(16),106,...set(3),12,0,11,11,...get(4),...get(5),...v(174),...get(6),...get(7),...v(174),...v(174),...set(4));
 for(let i=0;i<4;i++){b.push(...get(4),...v(27,i));if(i)b.push(106);}
 b.push(...set(2),2,64,3,64,...get(3),...get(0),79,13,1,...get(2),...get(3),...con(2),116,40,2,...u(input));
 if(kind==='count')b.push(...get(1),74);
 b.push(106,...set(2),...get(3),...con(1),106,...set(3),12,0,11,11,...get(2),11);return b;
}
export function emitShared(node){
 const map=node.interface.kind==='slice-map';
 if(map)verifyPipeline(node.implementation);else verify(node.implementation);
 const simd=map?null:recognize(node.implementation);
 const bodies=[0,1].map(slot=>simd?simdBody(slot,simd):scalarBody(node,slot));
 return Buffer.from([0,97,115,109,1,0,0,0,
 ...sec(1,[1,96,2,127,127,1,127]),...sec(2,[1,...name('host'),...name('memory'),2,1,8,8]),
 ...sec(3,[2,0,0]),...sec(7,[2,...name('run0'),0,0,...name('run1'),0,1]),
 ...sec(10,[2,...bodies.flatMap(b=>[...u(b.length),...b])])]);
}
function fail(msg){throw Error('shared translation: '+msg);}
function checkBody(b,node,slot,simd){
 const p=node.implementation,map=node.interface.kind==='slice-map',input=slot*262144,output=(1-slot)*262144;
 const get=i=>b.exact(32,i),set=i=>b.exact(33,i),con=x=>{b.exact(65);if(b.signed()!==x)fail('constant');};
 const offset=x=>{if(b.uint()!==x)fail('wrong slot offset');};
 const vec=op=>{b.exact(253);if(b.uint()!==op)fail('SIMD opcode');};
 if(simd){
  b.exact(2,2,127,5,123);get(0);con(65536);b.exact(75,4,64,0,11);get(1);vec(17);set(8);
  b.exact(2,64,3,64);get(3);con(16);b.exact(106);get(0);b.exact(75,13,1);
  for(let i=0;i<4;i++){
   get(4+i);get(3);con(2);b.exact(116);vec(0);
   if(b.uint()!==4)fail('vector alignment');offset(input+i*16);
   if(simd==='count'){get(8);vec(59);vec(177);}else vec(174);set(4+i);
  }
  get(3);con(16);b.exact(106);set(3);b.exact(12,0,11,11);
  get(4);get(5);vec(174);get(6);get(7);vec(174);vec(174);set(4);
  for(let i=0;i<4;i++){get(4);vec(27);b.exact(i);if(i)b.exact(106);}
  set(2);b.exact(2,64,3,64);get(3);get(0);b.exact(79,13,1);
  get(2);get(3);con(2);b.exact(116,40,2);offset(input);
  if(simd==='count'){get(1);b.exact(74);}
  b.exact(106);set(2);
 }else{
  b.exact(1,3,127);get(0);con(65536);b.exact(75,4,64,0,11);
  con(map?0:p.init);set(2);con(0);set(3);b.exact(2,64,3,64);get(3);get(0);b.exact(79,13,1);
  get(3);con(2);b.exact(116,40,2);offset(input);set(4);
  if(map){
   checkExpression(b,p.keep);b.exact(4,64);get(2);con(2);b.exact(116);checkExpression(b,p.value);b.exact(54,2);offset(output);
   get(2);con(1);b.exact(106);set(2);b.exact(11);
  }else{checkExpression(b,p.step);set(2);}
 }
 get(3);con(1);b.exact(106);set(3);b.exact(12,0,11,11);get(2);b.exact(11);b.end();
}
export function checkShared(bytes,node){
 const p=node.implementation,map=node.interface.kind==='slice-map';if(map)verifyPipeline(p);else verify(p);
 // Separate exact recognition from the emitter's recognizer.
 const step=JSON.stringify(p.step),simd=!map&&p.init===0?(step===JSON.stringify(['add','acc','item'])?'sum':step===JSON.stringify(['if',['gt_s','item','param'],['add','acc',1],'acc'])?'count':null):null;
 const r=new Reader(bytes);r.exact(0,97,115,109,1,0,0,0);
 let q=r.section(1);q.exact(1,96,2,127,127,1,127);q.end();
 q=r.section(2);q.exact(1);q.name('host');q.name('memory');q.exact(2,1,8,8);q.end();
 q=r.section(3);q.exact(2,0,0);q.end();
 q=r.section(7);q.exact(2);q.name('run0');q.exact(0,0);q.name('run1');q.exact(0,1);q.end();
 q=r.section(10);q.exact(2);checkBody(q.sub(),node,0,simd);checkBody(q.sub(),node,1,simd);q.end();r.end();
 if(!WebAssembly.validate(bytes))fail('engine validation');return true;
}
export function createArena(){
 const memory=new WebAssembly.Memory({initial:8,maximum:8}),view=new DataView(memory.buffer);
 const slots=[new Int32Array(memory.buffer,0,CAP),new Int32Array(memory.buffer,STRIDE,CAP)];
 return Object.freeze({memory,
  write(input){if(LE)slots[0].set(input);else for(let i=0;i<input.length;i++)view.setInt32(4*i,input[i],true);},
  read(slot,n){if(LE)return slots[slot].slice(0,n);return Int32Array.from({length:n},(_,i)=>view.getInt32(slot*STRIDE+4*i,true));}
 });
}
const ordinary=x=>x instanceof Int32Array?Array.from(x):x;
export function instantiateSharedLeaf(node,mod,arena){
 const exports=new WebAssembly.Instance(mod,{host:{memory:arena.memory}}).exports,map=node.interface.kind==='slice-map';
 const resident=(n,param,slot)=>{
  if(!Number.isInteger(n)||n<0||n>CAP||!i32(param)||(slot!==0&&slot!==1))throw Error('invalid resident slice');
  const out=(slot===0?exports.run0:exports.run1)(n,param);
  if(map&&(out<0||out>n))throw Error('invalid resident output length');
  return out;
 };
 const prepared=(input,param)=>{arena.write(input);const out=resident(input.length,param,0);return map?arena.read(1,out):out;};
 return Object.freeze({resident,prepared,fn:(input,param)=>ordinary(prepared(...sliceArgs([input,param])))});
}
export function instantiateSharedFlow(node,plan,children,arena){
 const prepared=(input,param)=>{
  arena.write(input);let n=input.length,slot=0;
  for(const id of plan){
   const child=children.get(id);if(!child?.resident)throw Error('missing resident leaf link');
   const out=child.resident(n,param,slot);
   if(child.node.interface.result==='i32')return out;
   n=out;slot=1-slot;
  }
  return arena.read(slot,n);
 };
 return Object.freeze({prepared,fn:(input,param)=>ordinary(prepared(...sliceArgs([input,param])))});
}
