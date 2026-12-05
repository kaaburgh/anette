// Independent decoder: consume actual bytes, verify exact fixed memory/control skeleton
// and recursively check the stack-machine instruction sequence against the validated expression.
import {verify,CAP} from './slice.mjs';
const binaryOps={add:106,sub:107,mul:108,and:113,or:114,xor:115,shl:116,shr_u:118,eq:70,ne:71,lt_s:72,lt_u:73,gt_s:74,gt_u:75};
const regs={param:1,acc:2,idx:3,item:4};
function bad(msg){throw Error('translation: '+msg);}
export class Reader{
 constructor(b){this.b=Uint8Array.from(b);this.p=0;}
 byte(){if(this.p>=this.b.length)bad('truncated');return this.b[this.p++];}
 exact(...a){for(const x of a)if(this.byte()!==x)bad('unexpected byte at '+(this.p-1));}
 uint(){let n=0;for(let i=0;i<5;i++){const b=this.byte();n+=(b&127)*2**(i*7);if(!(b&128)){if(n>0xffffffff)bad('u32 overflow');return n;}}bad('long u32');}
 signed(){let n=0n;for(let i=0;i<5;i++){const b=this.byte();n|=BigInt(b&127)<<BigInt(i*7);if(!(b&128)){if(b&64)n-=1n<<BigInt((i+1)*7);if(n< -2147483648n||n>2147483647n)bad('i32 overflow');return Number(n);}}bad('long i32');}
 sub(){const n=this.uint();if(n>this.b.length-this.p)bad('invalid length');const r=new Reader(this.b.slice(this.p,this.p+n));this.p+=n;return r;}
 section(id){this.exact(id);return this.sub();}
 name(s){if(this.uint()!==s.length)bad('name length');this.exact(...Buffer.from(s));}
 end(){if(this.p!==this.b.length)bad('trailing bytes');}
}
export function checkTranslation(bytes,program){
 verify(program);const r=new Reader(bytes);r.exact(0,97,115,109,1,0,0,0);
 let q=r.section(1);q.exact(1,96,2,127,127,1,127);q.end();
 q=r.section(3);q.exact(1,0);q.end();
 q=r.section(5);q.exact(1,1,4,4);q.end();
 q=r.section(7);q.exact(2);q.name('memory');q.exact(2,0);q.name('run');q.exact(0,0);q.end();
 q=r.section(10);q.exact(1);const b=q.sub();q.end();r.end();
 const get=i=>b.exact(32,i),set=i=>b.exact(33,i),con=x=>{b.exact(65);if(b.signed()!==x)bad('wrong constant');};

 b.exact(1,3,127);get(0);con(CAP);b.exact(75,4,64,0,11);
 con(program.init);set(2);con(0);set(3);
 b.exact(2,64,3,64);get(3);get(0);b.exact(79,13,1);
 get(3);con(2);b.exact(116,40,2,0);set(4);
 checkExpression(b,program.step);set(2);get(3);con(1);b.exact(106);set(3);b.exact(12,0,11,11);get(2);b.exact(11);b.end();
 if(!WebAssembly.validate(bytes))bad('engine validation');
 return true;
}

export function checkExpression(b,x){
 if(typeof x==='number'){b.exact(65);if(b.signed()!==x)bad('wrong expression constant');return;}
 if(typeof x==='string'){b.exact(32,regs[x]);return;}
 if(x[0]==='if'){checkExpression(b,x[1]);b.exact(4,127);checkExpression(b,x[2]);b.exact(5);checkExpression(b,x[3]);b.exact(11);return;}
 checkExpression(b,x[1]);checkExpression(b,x[2]);b.exact(binaryOps[x[0]]);
}
