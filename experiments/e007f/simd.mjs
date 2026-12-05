// Direct SIMD specialization for exactly recognized associative reductions.
// Encoding reference: https://github.com/WebAssembly/simd/blob/main/proposals/simd/BinarySIMD.md
import {CAP,verify} from './slice.mjs';
import {Reader} from './translation.mjs';
const sum=['add','acc','item'],count=['if',['gt_s','item','param'],['add','acc',1],'acc'];
export function recognize(p){
 verify(p);if(p.init!==0)return null;
 const x=JSON.stringify(p.step);return x===JSON.stringify(sum)?'sum':x===JSON.stringify(count)?'count':null;
}
function u(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function s(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const sec=(i,a)=>[i,...u(a.length),...a],name=x=>[x.length,...Buffer.from(x)],get=i=>[32,i],set=i=>[33,i],con=x=>[65,...s(x)],v=(op,...args)=>[253,...u(op),...args];
export function emitSimd(p){
 const kind=recognize(p);if(!kind)throw Error('unsupported SIMD specialization');
 // scalar locals acc=2,idx=3; four zero-initialized vectors 4..7, param splat=8.
 const body=[2,2,127,5,123,...get(0),...con(CAP),75,4,64,0,11,
 ...get(1),...v(17),...set(8),
 2,64,3,64,...get(3),...con(16),106,...get(0),75,13,1];
 for(let i=0;i<4;i++){
  body.push(...get(4+i),...get(3),...con(2),116,...v(0,4,i*16));
  if(kind==='count')body.push(...get(8),...v(59),...v(177));
  else body.push(...v(174));
  body.push(...set(4+i));
 }
 body.push(...get(3),...con(16),106,...set(3),12,0,11,11,
  ...get(4),...get(5),...v(174),...get(6),...get(7),...v(174),...v(174),...set(4));
 for(let i=0;i<4;i++){body.push(...get(4),...v(27,i));if(i)body.push(106);}
 body.push(...set(2),2,64,3,64,...get(3),...get(0),79,13,1,
 ...get(2),...get(3),...con(2),116,40,2,0);
 if(kind==='count')body.push(...get(1),74);
 body.push(106,...set(2),...get(3),...con(1),106,...set(3),12,0,11,11,...get(2),11);
 return Uint8Array.from([0,97,115,109,1,0,0,0,...sec(1,[1,96,2,127,127,1,127]),...sec(3,[1,0]),...sec(5,[1,1,4,4]),...sec(7,[2,...name('memory'),2,0,...name('run'),0,0]),...sec(10,[1,...u(body.length),...body])]);
}
// Independent recognizer and actual binary decoder, not a byte-for-byte re-emission.
export function checkSimd(bytes,p){
 verify(p);
 const a=p.step;
 const isSum=p.init===0&&Array.isArray(a)&&a.length===3&&a[0]==='add'&&a[1]==='acc'&&a[2]==='item';
 const isCount=p.init===0&&Array.isArray(a)&&a.length===4&&a[0]==='if'&&Array.isArray(a[1])&&a[1].length===3&&a[1][0]==='gt_s'&&a[1][1]==='item'&&a[1][2]==='param'&&Array.isArray(a[2])&&a[2].length===3&&a[2][0]==='add'&&a[2][1]==='acc'&&a[2][2]===1&&a[3]==='acc';
 if(!isSum&&!isCount)throw Error('translation: not an eligible reduction');
 const r=new Reader(bytes);r.exact(0,97,115,109,1,0,0,0);
 let q=r.section(1);q.exact(1,96,2,127,127,1,127);q.end();q=r.section(3);q.exact(1,0);q.end();q=r.section(5);q.exact(1,1,4,4);q.end();
 q=r.section(7);q.exact(2);q.name('memory');q.exact(2,0);q.name('run');q.exact(0,0);q.end();q=r.section(10);q.exact(1);const b=q.sub();q.end();r.end();
 const get=i=>b.exact(32,i),set=i=>b.exact(33,i),con=x=>{b.exact(65);if(b.signed()!==x)throw Error('translation: constant');},vec=op=>{b.exact(253);if(b.uint()!==op)throw Error('translation: SIMD opcode');};
 b.exact(2,2,127,5,123);get(0);con(65536);b.exact(75,4,64,0,11);get(1);vec(17);set(8);
 b.exact(2,64,3,64);get(3);con(16);b.exact(106);get(0);b.exact(75,13,1);
 for(let lane=0;lane<4;lane++){
  get(4+lane);get(3);con(2);b.exact(116);vec(0);
  if(b.uint()!==4||b.uint()!==lane*16)throw Error('translation: vector load alignment/offset');
  if(isCount){get(8);vec(59);vec(177);}else vec(174);set(4+lane);
 }
 get(3);con(16);b.exact(106);set(3);b.exact(12,0,11,11);
 get(4);get(5);vec(174);get(6);get(7);vec(174);vec(174);set(4);
 for(let lane=0;lane<4;lane++){get(4);vec(27);b.exact(lane);if(lane)b.exact(106);}
 set(2);b.exact(2,64,3,64);get(3);get(0);b.exact(79,13,1);get(2);get(3);con(2);b.exact(116,40,2,0);
 if(isCount){get(1);b.exact(74);}
 b.exact(106);set(2);get(3);con(1);b.exact(106);set(3);b.exact(12,0,11,11);get(2);b.exact(11);b.end();
 if(!WebAssembly.validate(bytes))throw Error('translation: engine rejected');return true;
}
