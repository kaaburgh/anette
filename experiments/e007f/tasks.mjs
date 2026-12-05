export const tasks=[
 {id:'sum',program:{init:0,step:['add','acc','item']},oracle:(a,p)=>a.reduce((s,x)=>(s+x)|0,0)},
 {id:'count',program:{init:0,step:['if',['gt_s','item','param'],['add','acc',1],'acc']},oracle:(a,p)=>a.filter(x=>x>p).length},
 {id:'max',program:{init:-2147483648,step:['if',['gt_s','item','acc'],'item','acc']},oracle:(a,p)=>a.reduce((s,x)=>Math.max(s,x),-2147483648)},
 {id:'hash',program:{init:0,step:['add',['mul',['xor','acc','item'],16777619],'param']},oracle:(a,p)=>{let h=0n;for(const x of a)h=BigInt.asIntN(32,(h^BigInt(x))*16777619n+BigInt(p));return Number(h);}},
 {id:'filtered_energy',program:{init:0,step:['if',['lt_u','item','param'],['add','acc',['mul','item','item']],'acc']},oracle:(a,p)=>{let s=0n;for(const x of a)if((x>>>0)<(p>>>0))s+=BigInt(x)*BigInt(x);return Number(BigInt.asIntN(32,s));}},
 {id:'weighted_sum',program:{init:0,step:['add','acc',['mul','item',['add','idx','param']]]},oracle:(a,p)=>{let s=0n;for(let i=0;i<a.length;i++)s+=BigInt(a[i])*BigInt(i+p);return Number(BigInt.asIntN(32,s));}}
];
export function data(n,seed=1){let x=seed>>>0||1;return Int32Array.from({length:n},()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x|0;});}
