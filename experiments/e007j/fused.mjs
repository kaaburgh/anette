// Narrow release optimization pilot: verified named pure flow -> one SIMD kernel.
// WebAssembly SIMD binary encoding: https://github.com/WebAssembly/simd/blob/main/proposals/simd/BinarySIMD.md
import {CAP} from '../e007f/slice.mjs';import {Reader} from '../e007f/translation.mjs';
import {verifyFlow,FLOW_CERT,validateBorrowed} from './semantics.mjs';
export const FUSED_BACKEND='wasm-fused-contract-v1';
export function eligibleFused(node){
 const p=node.contract?.primitives;
 return node.interface?.kind==='slice-flow'&&Array.isArray(p)&&p[0]==='add-param'&&p.at(-1)==='sum'&&(p.length===2||p.length===3&&p[1]==='filter-gt');
}
function kind(node,read){
 verifyFlow(node,new Map(node.dependencies.map(d=>[d.id,read(d.id)])),FLOW_CERT);
 const sequence=JSON.stringify(node.contract.primitives);
 if(sequence==='["add-param","sum"]')return 'map-sum';
 if(sequence==='["add-param","filter-gt","sum"]')return 'map-filter-sum';
 throw Error('unsupported fused flow');
}
function u(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function s(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const sec=(i,a)=>[i,...u(a.length),...a],name=x=>[x.length,...Buffer.from(x)],get=i=>[32,i],set=i=>[33,i],con=x=>[65,...s(x)],v=(op,...args)=>[253,...u(op),...args];
export function emitFused(node,read){
 const filtered=kind(node,read)==='map-filter-sum';
 // i32 acc=2,idx=3,mapped=4; v128 accumulators=5..8,param=9,tmp=10.
 const body=[2,3,127,6,123,...get(0),...con(CAP),75,4,64,0,11,
 ...get(1),...v(17),...set(9),2,64,3,64,...get(3),...con(16),106,...get(0),75,13,1];
 for(let i=0;i<4;i++){
  body.push(...get(5+i),...get(3),...con(2),116,...v(0,4,i*16),...get(9),...v(174));
  if(filtered)body.push(34,10,...get(10),...get(9),...v(59),...v(78));
  body.push(...v(174),...set(5+i));
 }
 body.push(...get(3),...con(16),106,...set(3),12,0,11,11,
 ...get(5),...get(6),...v(174),...get(7),...get(8),...v(174),...v(174),...set(5));
 for(let i=0;i<4;i++){body.push(...get(5),...v(27,i));if(i)body.push(106);}
 body.push(...set(2),2,64,3,64,...get(3),...get(0),79,13,1,
 ...get(3),...con(2),116,40,2,0,...get(1),106,...set(4));
 if(filtered)body.push(...get(4),...get(1),74,4,64);
 body.push(...get(2),...get(4),106,...set(2));if(filtered)body.push(11);
 body.push(...get(3),...con(1),106,...set(3),12,0,11,11,...get(2),11);
 return Buffer.from([0,97,115,109,1,0,0,0,...sec(1,[1,96,2,127,127,1,127]),...sec(3,[1,0]),...sec(5,[1,1,4,4]),...sec(7,[2,...name('memory'),2,0,...name('run'),0,0]),...sec(10,[1,...u(body.length),...body])]);
}
export function checkFused(bytes,node,read){
 // Independently require the actual ordered, verified leaf contracts; no arbitrary
 // fusion of index-dependent, nonassociative, stateful or custom operations.
 verifyFlow(node,new Map(node.dependencies.map(d=>[d.id,read(d.id)])),FLOW_CERT);
 const p=node.contract.primitives;if(!Array.isArray(p)||p[0]!=='add-param'||p.at(-1)!=='sum'||!(p.length===2||p.length===3&&p[1]==='filter-gt'))throw Error('unsupported fused flow');
 const filtered=p.length===3,r=new Reader(bytes);r.exact(0,97,115,109,1,0,0,0);
 let q=r.section(1);q.exact(1,96,2,127,127,1,127);q.end();q=r.section(3);q.exact(1,0);q.end();q=r.section(5);q.exact(1,1,4,4);q.end();
 q=r.section(7);q.exact(2);q.name('memory');q.exact(2,0);q.name('run');q.exact(0,0);q.end();q=r.section(10);q.exact(1);const b=q.sub();q.end();r.end();
 const get=i=>b.exact(32,i),set=i=>b.exact(33,i),con=x=>{b.exact(65);if(b.signed()!==x)throw Error('fused translation: constant');},vec=op=>{b.exact(253);if(b.uint()!==op)throw Error('fused translation: SIMD opcode');};
 b.exact(2,3,127,6,123);get(0);con(65536);b.exact(75,4,64,0,11);get(1);vec(17);set(9);
 b.exact(2,64,3,64);get(3);con(16);b.exact(106);get(0);b.exact(75,13,1);
 for(let i=0;i<4;i++){
  get(5+i);get(3);con(2);b.exact(116);vec(0);if(b.uint()!==4||b.uint()!==i*16)throw Error('fused translation: load offset');get(9);vec(174);
  if(filtered){b.exact(34,10);get(10);get(9);vec(59);vec(78);}
  vec(174);set(5+i);
 }
 get(3);con(16);b.exact(106);set(3);b.exact(12,0,11,11);
 get(5);get(6);vec(174);get(7);get(8);vec(174);vec(174);set(5);
 for(let i=0;i<4;i++){get(5);vec(27);b.exact(i);if(i)b.exact(106);}
 set(2);b.exact(2,64,3,64);get(3);get(0);b.exact(79,13,1);get(3);con(2);b.exact(116,40,2,0);get(1);b.exact(106);set(4);
 if(filtered){get(4);get(1);b.exact(74,4,64);}
 get(2);get(4);b.exact(106);set(2);if(filtered)b.exact(11);
 get(3);con(1);b.exact(106);set(3);b.exact(12,0,11,11);get(2);b.exact(11);b.end();
 if(!WebAssembly.validate(bytes))throw Error('fused translation: engine rejected');return true;
}
// Trusted internal backend; callers must supply already verified graph records.
export function prepareFusedNode(node,read,existing){
 const b=existing===undefined?emitFused(node,read):Buffer.from(existing);checkFused(b,node,read);
 const instance=new WebAssembly.Instance(new WebAssembly.Module(b)),view=new Int32Array(instance.exports.memory.buffer),dv=new DataView(view.buffer),le=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
 const run=(input,p)=>{validateBorrowed(input,p);if(le)view.set(input);else for(let i=0;i<input.length;i++)dv.setInt32(i*4,input[i],true);return instance.exports.run(input.length,p);};
 for(const t of node.tests)if(run(Int32Array.from(t.args[0]),t.args[1])!==t.expected)throw Error('fused acceptance test failed');
 return Object.freeze({run,artifact:()=>Buffer.from(b)});
}

export function prepareFused(project,pin,id){
 const node=project.inspect(pin,id).node,read=id=>project.inspect(pin,id).node;
 return prepareFusedNode(node,read);
}
