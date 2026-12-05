// Typed, bounded memory pilot. Exact finite primitive contracts, not a general SMT prover.
import {CAP,verify,interpret,emit} from '../e007f/slice.mjs';
import {checkTranslation} from '../e007f/translation.mjs';
import {verifyPipeline,emitPipeline,checkPipeline} from '../e007f/pipeline.mjs';
import {recognize,emitSimd,checkSimd} from '../e007f/simd.mjs';
import {Rejected} from '../e005/proof.mjs';
export const TYPED_BACKEND='wasm-typed-components-v1',MAX_MEMORY_COMPONENTS=64;
export const REDUCE=Object.freeze({kind:'slice-reduce',input:'readonly-i32-slice',parameter:'i32',result:'i32'});
export const MAP=Object.freeze({kind:'slice-map',input:'readonly-i32-slice',parameter:'i32',result:'owned-i32-slice'});
export const CERT=Object.freeze(['slice-normal-form-v1']);
export const i32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const fail=(code,msg)=>{throw new Rejected(code,msg);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function exact(x,y){return x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===Object.keys(y).sort().join(',')&&Object.keys(y).every(k=>x[k]===y[k]);}
export function isSlice(iface){return ['slice-reduce','slice-map'].includes(iface?.kind);}
const reductions=new Map([
 ['sum',{init:0,step:['add','acc','item']}],
 ['count-gt',{init:0,step:['if',['gt_s','item','param'],['add','acc',1],'acc']}],
 ['max',{init:-2147483648,step:['if',['gt_s','item','acc'],'item','acc']}],
 ['hash',{init:0,step:['add',['mul',['xor','acc','item'],16777619],'param']}],
 ['energy-lt-u',{init:0,step:['if',['lt_u','item','param'],['add','acc',['mul','item','item']],'acc']}],
 ['weighted-sum',{init:0,step:['add','acc',['mul','item',['add','idx','param']]]}]
]);
const maps=new Map([
 ['add-param',{keep:['eq',0,0],value:['add','item','param']}],
 ['filter-gt',{keep:['gt_s','item','param'],value:'item'}],
 ['filter-square-lt-u',{keep:['lt_u','item','param'],value:['mul','item','item']}]
]);
function reference(iface,contract){
 if(!isSlice(iface)||!exact(iface,iface.kind==='slice-reduce'?REDUCE:MAP))fail('interface','invalid typed slice interface');
 if(!contract||Object.getPrototypeOf(contract)!==Object.prototype||Object.keys(contract).sort().join(',')!=='maxLength,primitive'||contract.maxLength!==CAP)fail('contract','expected bounded primitive contract');
 const p=(iface.kind==='slice-reduce'?reductions:maps).get(contract.primitive);if(!p)fail('contract','unknown slice primitive');
 return p;
}
const commutative=new Set(['add','mul','and','or','xor','eq','ne']);
// Only total wrapping i32 expressions; no side effects, traps, floating point or unbounded loops.
function normal(x){
 if(!Array.isArray(x))return x;
 const [op,...raw]=x,args=raw.map(normal);
 if(op==='if'){if(same(args[1],args[2]))return args[1];return [op,...args];}
 let [a,b]=args;
 if(op==='gt_s'||op==='gt_u')return normal([op==='gt_s'?'lt_s':'lt_u',b,a]);
 if(op==='add'||op==='or'||op==='xor'){if(a===0)return b;if(b===0)return a;}
 if(op==='sub'){if(b===0)return a;if(same(a,b))return 0;}
 if(op==='mul'){if(a===0||b===0)return 0;if(a===1)return b;if(b===1)return a;}
 if(op==='and'){if(a===0||b===0)return 0;if(a===-1)return b;if(b===-1)return a;}
 if((op==='shl'||op==='shr_u')&&b===0)return a;
 if(op==='xor'&&same(a,b))return 0;
 if(commutative.has(op)&&JSON.stringify(a)>JSON.stringify(b))[a,b]=[b,a];
 return [op,a,b];
}
export function verifySlice(fields,deps,certificate){
 const {interface:iface,contract,implementation:p}=fields,ref=reference(iface,contract);
 if(deps.size)fail('dependency','slice leaf may not declare calls');
 if(!same(certificate,CERT))fail('certificate','expected slice-normal-form-v1 certificate');
 try{if(iface.kind==='slice-reduce')verify(p);else verifyPipeline(p);}catch(e){fail('slice_type',String(e.message));}
 const ok=iface.kind==='slice-reduce'?p.init===ref.init&&same(normal(p.step),normal(ref.step)):same(normal(p.keep),normal(ref.keep))&&same(normal(p.value),normal(ref.value));
 if(!ok)fail('postcondition','implementation is not equivalent to the declared primitive under supported rewrite rules');
 return true;
}
export function deriveSlice(fields,deps){verifySlice(fields,deps,CERT);return [...CERT];}
export function sliceArgs(args){
 if(!Array.isArray(args)||args.length!==2||!Array.isArray(args[0])||args[0].length>CAP||!i32(args[1]))fail('precondition','expected bounded i32 array and i32 parameter');
 const input=args[0],a=new Int32Array(input.length);for(let i=0;i<input.length;i++){if(!Object.hasOwn(input,i)||!i32(input[i]))fail('precondition','invalid i32 slice element');a[i]=input[i];}
 return [a,args[1]];
}
export function validSliceResult(iface,value){
 if(iface.kind==='slice-reduce')return i32(value);
 if(!Array.isArray(value)||value.length>CAP)return false;
 for(let i=0;i<value.length;i++)if(!Object.hasOwn(value,i)||!i32(value[i]))return false;return true;
}
export function sameSliceResult(iface,a,b){return validSliceResult(iface,a)&&validSliceResult(iface,b)&&(iface.kind==='slice-reduce'?a===b:same(a,b));}
// Independent concrete map interpreter. All arithmetic exactly modulo 2^32 via BigInt.
function evaluate(x,env){
 if(typeof x==='number')return BigInt(x);
 if(typeof x==='string')return env[x];
 const [op,a,b,c]=x;if(op==='if')return evaluate(a,env)?evaluate(b,env):evaluate(c,env);
 const l=evaluate(a,env),r=evaluate(b,env),wrap=v=>BigInt.asIntN(32,v),u=v=>BigInt.asUintN(32,v);
 switch(op){
 case 'add':return wrap(l+r);case 'sub':return wrap(l-r);case 'mul':return wrap(l*r);case 'and':return wrap(l&r);case 'or':return wrap(l|r);case 'xor':return wrap(l^r);
 case 'shl':return wrap(l<<(r&31n));case 'shr_u':return wrap(u(l)>>(r&31n));
 case 'eq':return l===r;case 'ne':return l!==r;case 'lt_s':return l<r;case 'gt_s':return l>r;case 'lt_u':return u(l)<u(r);case 'gt_u':return u(l)>u(r);
 default:throw Error('unknown expression');
 }
}
export function interpretSlice(node,args){
 const [a,p]=sliceArgs(args);
 if(node.interface.kind==='slice-reduce')return interpret(node.implementation,a,p);
 const out=[];for(let i=0;i<a.length;i++){const env={idx:BigInt(i),item:BigInt(a[i]),param:BigInt(p)};if(evaluate(node.implementation.keep,env))out.push(Number(evaluate(node.implementation.value,env)));}return out;
}
function strategy(node){
 if(node.interface.kind==='slice-map')return {emit:emitPipeline,check:checkPipeline};
 return recognize(node.implementation)?{emit:emitSimd,check:checkSimd}:{emit,check:checkTranslation};
}
export function emitSlice(node){return Buffer.from(strategy(node).emit(node.implementation));}
export function checkSlice(bytes,node){strategy(node).check(bytes,node.implementation);return true;}
export function instantiateSlice(node,mod){
 const instance=new WebAssembly.Instance(mod),memory=instance.exports.memory,view=new DataView(memory.buffer),map=node.interface.kind==='slice-map';
 // Private scratch memory, synchronous no-reentry call. Only initialized input and copied output exposed.
 return (input,param)=>{
  const [a,p]=sliceArgs([input,param]);for(let i=0;i<a.length;i++)view.setInt32(i*4,a[i],true);
  const out=instance.exports.run(a.length,p);
  if(!map)return out;
  if(out<0||out>a.length)fail('runtime','invalid output prefix length');
  return Array.from({length:out},(_,i)=>view.getInt32(CAP*4+4*i,true));
 };
}
