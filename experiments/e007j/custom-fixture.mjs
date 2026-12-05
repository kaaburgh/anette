import {CAP} from '../e007f/slice.mjs';import {REDUCE,MAP,CERT,FLOW_CERT} from './semantics.mjs';
export const weighted=(a,p)=>{let s=0n;for(let i=0;i<a.length;i++)s+=BigInt(a[i])*BigInt(i+p);return Number(BigInt.asIntN(32,s));};
export const mapped=(a,p)=>a.filter(x=>(x&1)!==0).map(x=>Math.imul((x+p)|0,3));
export const combined=(a,p)=>weighted(mapped(a,p),p);
const inputs=[[],[1,-2,3],[-2147483648,2147483647,0,-1,1],[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17]];
const examples=oracle=>inputs.flatMap(a=>[-1,2147483647].map(p=>({args:[a,p],expected:oracle(a,p)})));
export function customFixture(){
 const reduce={id:'weighted',interface:REDUCE,contract:{maxLength:CAP,reference:{init:0,step:['add',['add','acc',['mul','item','idx']],['mul','item','param']]}},implementation:{init:0,step:['add','acc',['mul','item',['add','idx','param']]]},dependencies:[],tests:examples(weighted)};
 const map={id:'custom-map',interface:MAP,contract:{maxLength:CAP,reference:{keep:['ne',['and','item',1],0],value:['add',['mul','item',3],['mul','param',3]]}},implementation:{keep:['ne',['and','item',1],0],value:['mul',['add','item','param'],3]},dependencies:[],tests:examples(mapped)};
 const flow={id:'custom-flow',interface:{kind:'slice-flow',input:'readonly-i32-slice',parameter:'i32',result:'i32'},contract:{maxLength:CAP,contracts:[map,reduce].map(n=>({interface:n.interface,contract:n.contract}))},implementation:{stages:[map.id,reduce.id]},dependencies:[map,reduce].map(n=>({id:n.id,assumption:'contract'})),tests:examples(combined)};
 return {nodes:[reduce,map,flow],certificates:[{id:reduce.id,certificate:['slice-rewrite-v1',[{field:'step',path:[2],rule:'distribute-left'},{field:'step',path:[],rule:'associate-left'}]]},{id:map.id,certificate:['slice-rewrite-v1',[{field:'value',path:[],rule:'distribute-right'}]]},{id:flow.id,certificate:[...FLOW_CERT]}]};
}
