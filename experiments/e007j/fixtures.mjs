import {REDUCE,MAP,CERT} from './semantics.mjs';
import {CAP} from '../e007f/slice.mjs';
const cases=[{input:[],param:0},{input:[1,-2,3],param:0},{input:[2147483647,1,-2147483648,0],param:1},{input:[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17],param:7}];
export const sumOracle=(a,p)=>a.reduce((s,x)=>(s+x)|0,0);
export const countOracle=(a,p)=>a.filter(x=>x>p).length;
export const mapOracle=(a,p)=>a.map(x=>(x+p)|0);
export const filterOracle=(a,p)=>a.filter(x=>x>p);
function node(id,iface,primitive,implementation,oracle){return {id,interface:iface,contract:{primitive,maxLength:CAP},implementation,dependencies:[],tests:cases.map(({input,param})=>({args:[input,param],expected:oracle(input,param)}))};}
export function fixture(){
 const nodes=[node('sum',REDUCE,'sum',{init:0,step:['add','acc','item']},sumOracle),node('count',REDUCE,'count-gt',{init:0,step:['if',['gt_s','item','param'],['add','acc',1],'acc']},countOracle),node('map',MAP,'add-param',{keep:['eq',0,0],value:['add','item','param']},mapOracle),node('filter',MAP,'filter-gt',{keep:['gt_s','item','param'],value:'item'},filterOracle)];
 return {nodes,certificates:nodes.map(n=>({id:n.id,certificate:[...CERT]}))};
}
export function sumEdit(i=0){return {id:'sum',implementation:{init:0,step:i%2?['add','item',['add','acc',0]]:['add',['add',0,'item'],'acc']},certificate:[...CERT]};}
