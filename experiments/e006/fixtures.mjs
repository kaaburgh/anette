export const iface={params:1,result:'i32'},contract={inputs:[[0,100]],affine:['1','1'],output:[1,101]};
export const implementation=i=>({ops:[{op:'const',value:i},{op:'const',value:1-i},{op:'add',args:[1,2]},{op:'add',args:[0,3]}],result:4});
export const certificate=i=>[[String(i),'0'],[String(1-i),'0'],['1','0'],['1','1']];
export const id=i=>'f'+String(i).padStart(6,'0');
export const edit=(i,k=0)=>({id:id(k),implementation:implementation(i),certificate:certificate(i)});
export function fixture(n=2,g=100){
 const nodes=Array.from({length:n},(_,i)=>({id:id(i),interface:iface,contract,implementation:i%g?{ops:[{op:'call',callee:id(i-i%g),args:[0]}],result:1}:implementation(i),tests:[{args:[0],expected:1},{args:[5],expected:6},{args:[100],expected:101}],dependencies:i%g?[{id:id(i-i%g),assumption:'contract'}]:[]}));
 const certificates=nodes.map((v,i)=>({id:v.id,certificate:i%g?[['1','1']]:certificate(i)}));return {nodes,certificates};
}
