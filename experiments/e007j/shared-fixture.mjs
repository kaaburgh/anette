import {fixture,sumOracle,mapOracle,filterOracle} from './fixtures.mjs';import {FLOW_CERT} from './semantics.mjs';import {CAP} from '../e007f/slice.mjs';
function flow(id,stages,primitives,result,oracle){return {id,interface:{kind:'slice-flow',input:'readonly-i32-slice',parameter:'i32',result},contract:{primitives,maxLength:CAP},implementation:{stages},dependencies:[...new Set(stages)].map(id=>({id,assumption:'contract'})),tests:[[],[1,-2,3],[2147483647,0,-2147483648,1]].map(a=>({args:[a,1],expected:oracle(a,1)}))};}
export const oracles={
 process:(a,p)=>sumOracle(filterOracle(mapOracle(a,p),p),p),
 odd:(a,p)=>sumOracle(mapOracle(a,p),p),
 double:(a,p)=>mapOracle(mapOracle(a,p),p),
 single:(a,p)=>filterOracle(a,p)
};
export function sharedFixture(){
 const f=fixture(),flows=[flow('process',['map','filter','sum'],['add-param','filter-gt','sum'],'i32',oracles.process),flow('odd',['map','sum'],['add-param','sum'],'i32',oracles.odd),flow('double',['map','map'],['add-param','add-param'],'owned-i32-slice',oracles.double),flow('single',['filter'],['filter-gt'],'owned-i32-slice',oracles.single)];
 return {nodes:[...f.nodes,...flows],certificates:[...f.certificates,...flows.map(n=>({id:n.id,certificate:[...FLOW_CERT]}))]};
}
