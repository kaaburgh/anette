import {sharedFixture} from '../e007j/shared-fixture.mjs';
const iface={params:3,result:'i32'},inputs=[[1,1000],[0,999],[0,1]];
export const debit={id:'debit',interface:iface,contract:{inputs,affine:['0','1','0','-1'],output:[0,1000]},implementation:{ops:[{op:'sub',args:[0,2]}],result:3},dependencies:[],tests:[{args:[1,0,1],expected:0},{args:[1000,999,1],expected:999},{args:[12,23,0],expected:12}]};
export const credit={id:'credit',interface:iface,contract:{inputs,affine:['0','0','1','1'],output:[0,1000]},implementation:{ops:[{op:'add',args:[1,2]}],result:3},dependencies:[],tests:[{args:[1,0,1],expected:1},{args:[1000,999,1],expected:1000},{args:[12,23,0],expected:23}]};
export function fixture(a=600,b=400){
 const f=sharedFixture();
 return {nodes:[...f.nodes,structuredClone(debit),structuredClone(credit)],certificates:[...f.certificates,{id:'debit',certificate:[['0','1','0','-1']]},{id:'credit',certificate:[['0','0','1','1']]}],policy:{cells:[{id:'a',min:0,max:1000,initial:a},{id:'b',min:0,max:1000,initial:b}],invariants:[{id:'total',terms:[{cell:'a',weight:1},{cell:'b',weight:1}],value:1000}],operations:[{id:'move',updates:[{cell:'a',transition:'debit'},{cell:'b',transition:'credit'}]},{id:'back',updates:[{cell:'b',transition:'debit'},{cell:'a',transition:'credit'}]}]}};
}
export function edit(i=0){return {id:'debit',implementation:{ops:[{op:'const',value:i},{op:'sub',args:[3,3]},{op:'add',args:[0,4]},{op:'sub',args:[5,2]}],result:6},certificate:[[String(i),'0','0','0'],['0','0','0','0'],['0','1','0','0'],['0','1','0','-1']]};}
export const req=(requestId,expectedVersions,param=1,operation='move')=>({requestId,operation,expectedVersions,param});
