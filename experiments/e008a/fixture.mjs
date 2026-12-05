import {sharedFixture as shared} from '../e007j/shared-fixture.mjs';
// Exact affine transition on bounded state; old state 0..999, delta 0..1, result 0..1000.
const iface={params:2,result:'i32'};
export const increment={id:'increment',interface:iface,contract:{inputs:[[0,999],[0,1]],affine:['0','1','1'],output:[0,1000]},implementation:{ops:[{op:'add',args:[0,1]}],result:2},dependencies:[],tests:[{args:[0,0],expected:0},{args:[5,1],expected:6},{args:[999,1],expected:1000}]};
export const decrement={id:'decrement',interface:iface,contract:{inputs:[[1,1000],[0,1]],affine:['0','1','-1'],output:[0,1000]},implementation:{ops:[{op:'sub',args:[0,1]}],result:2},dependencies:[],tests:[{args:[1,1],expected:0},{args:[7,0],expected:7},{args:[1000,1],expected:999}]};
export function fixture(initial=0){
 const f=shared();return {nodes:[...f.nodes,increment,decrement],certificates:[...f.certificates,{id:'increment',certificate:[['0','1','1']]},{id:'decrement',certificate:[['0','1','-1']]}],policy:{cells:[{id:'counter',min:0,max:1000,initial},{id:'other',min:0,max:1000,initial:0}],operations:[{id:'inc',cell:'counter',transition:'increment'},{id:'dec',cell:'counter',transition:'decrement'},{id:'other-inc',cell:'other',transition:'increment'}]}};
}
export function edit(i=0){return {id:'increment',implementation:{ops:[{op:'const',value:i},{op:'sub',args:[2,2]},{op:'add',args:[0,3]},{op:'add',args:[4,1]}],result:5},certificate:[[String(i),'0','0'],['0','0','0'],['0','1','0'],['0','1','1']]};}
export const req=(requestId,expectedVersion,param=1,operation='inc')=>({requestId,operation,expectedVersion,param});
