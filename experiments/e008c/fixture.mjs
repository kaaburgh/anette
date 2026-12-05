import {fixture as multi} from '../e008b/fixture.mjs';
export function fixture(){
 const f=multi(),base=f.nodes.find(n=>n.id==='debit'),n={id:'emitAmount',interface:base.interface,contract:{inputs:base.contract.inputs,affine:['0','0','0','1'],output:[0,1]},implementation:{ops:[],result:2},dependencies:[],tests:[{args:[1,0,1],expected:1},{args:[5,9,0],expected:0}]};
 f.nodes.push(n);f.certificates.push({id:n.id,certificate:[]});
 f.policy.effects=[{id:'movement',min:0,max:1},{id:'balance',min:0,max:1000}];
 f.policy.operations=f.policy.operations.map(op=>({...op,effects:op.id==='move'?[{effect:'movement',transition:'emitAmount'},{effect:'balance',transition:'debit'}]:[{effect:'movement',transition:'emitAmount'}]}));
 return f;
}
export {req,edit} from '../e008b/fixture.mjs';
