// Trusted local control plane: atomic multi-cell effects with exact linear invariants.
// Generated code remains pure. All updates read the same old-state vector.
import {readContract} from '../e005/proof.mjs';
import {Conflict} from '../e006/durable.mjs';
export const MULTI_POLICY='transactional-linear-state-v1';
const MAX=64,MAX_UPDATES=7;
const validId=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(x);
const i32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const ver=x=>Number.isSafeInteger(x)&&x>=0;
const sort=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const shape=(x,keys)=>{if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).sort().join(',')!==keys.slice().sort().join(','))throw Error('invalid multi-state object shape');};
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x);}
function rowValue(c,r){if(!r||!i32(r.value)||r.value<c.min||r.value>c.max||!ver(r.version))throw Error('invalid persisted state');return {id:c.id,value:r.value,version:r.version};}
function checkInvariants(policy,values){
 for(const g of policy.invariants){let value=0n;for(const t of g.terms){const v=values.get(t.cell);if(!v)throw Error('missing invariant member');value+=BigInt(t.weight)*BigInt(v.value);}
  if(value!==BigInt(g.value))throw Error('linear state invariant violation: '+g.id);
 }
}
export function validateMultiPolicy(input,read){
 shape(input,['cells','operations','invariants']);
 if(!Array.isArray(input.cells)||!input.cells.length||input.cells.length>MAX||!Array.isArray(input.operations)||!input.operations.length||input.operations.length>MAX||!Array.isArray(input.invariants)||input.invariants.length>MAX)throw Error('invalid multi-state policy size');
 const cells=new Map(),ops=new Map(),invariants=new Map();
 for(const c of input.cells){
  shape(c,['id','min','max','initial']);if(!validId(c.id)||cells.has(c.id)||![c.min,c.max,c.initial].every(i32)||c.min>c.initial||c.initial>c.max)throw Error('invalid state cell');
  cells.set(c.id,{...c});
 }
 for(const g of input.invariants){
  shape(g,['id','terms','value']);if(!validId(g.id)||invariants.has(g.id)||!Number.isSafeInteger(g.value)||!Array.isArray(g.terms)||!g.terms.length||g.terms.length>MAX)throw Error('invalid linear invariant');
  const seen=new Set(),terms=[];
  for(const t of g.terms){shape(t,['cell','weight']);if(!cells.has(t.cell)||seen.has(t.cell)||!Number.isInteger(t.weight)||t.weight===0||Math.abs(t.weight)>1000000)throw Error('invalid invariant term');seen.add(t.cell);terms.push({...t});}
  terms.sort((a,b)=>a.cell<b.cell?-1:a.cell>b.cell?1:0);invariants.set(g.id,{id:g.id,terms,value:g.value});
 }
 const policy={cells:[...cells.values()].sort(sort),operations:[],invariants:[...invariants.values()].sort(sort)};
 checkInvariants(policy,new Map(policy.cells.map(c=>[c.id,{value:c.initial}])));
 for(const op of input.operations){
  shape(op,['id','updates']);if(!validId(op.id)||ops.has(op.id)||!Array.isArray(op.updates)||!op.updates.length||op.updates.length>MAX_UPDATES)throw Error('invalid multi-state operation');
  const seen=new Set(),specs=[];
  for(const u of op.updates){
   shape(u,['cell','transition']);if(!cells.has(u.cell)||seen.has(u.cell)||!validId(u.transition))throw Error('invalid state update');seen.add(u.cell);
   const n=read(u.transition),spec=readContract(n.interface,n.contract),c=cells.get(u.cell);
   if(spec.inputs.length!==op.updates.length+1||spec.output[0]<c.min||spec.output[1]>c.max)throw Error('transition does not preserve cell invariant');specs.push(spec);
  }
  for(const spec of specs){
   if(!equal(spec.inputs,specs[0].inputs))throw Error('transition preconditions must agree');
   op.updates.forEach((u,i)=>{const c=cells.get(u.cell),r=spec.inputs[i];if(r[0]<c.min||r[1]>c.max)throw Error('input outside cell domain');});
  }
  // For every invariant, the changed terms' weighted affine sum must equal
  // their old weighted sum, identically in all old inputs and parameter.
  for(const g of policy.invariants){
   const weights=new Map(g.terms.map(t=>[t.cell,BigInt(t.weight)])),delta=Array(op.updates.length+2).fill(0n);
   op.updates.forEach((u,i)=>{
    const w=weights.get(u.cell)??0n;
    for(let j=0;j<delta.length;j++)delta[j]+=w*specs[i].affine[j];
    delta[i+1]-=w;
   });
   if(delta.some(x=>x!==0n))throw Error('operation does not preserve linear invariant: '+g.id);
  }
  ops.set(op.id,{id:op.id,updates:op.updates.map(u=>({...u}))});
 }
 policy.operations=[...ops.values()].sort(sort);return policy;
}
export function createMultiSchema(db){
 db.exec("CREATE TABLE state_cells(id TEXT PRIMARY KEY,value INTEGER NOT NULL,version INTEGER NOT NULL CHECK(version>=0)); CREATE TABLE multi_receipts(seq INTEGER PRIMARY KEY AUTOINCREMENT,request_id TEXT NOT NULL UNIQUE,generation INTEGER NOT NULL REFERENCES revisions(generation),request TEXT NOT NULL,result TEXT NOT NULL);");
}
export function initializeMulti(db,policy){const insert=db.prepare('INSERT INTO state_cells(id,value,version) VALUES(?,?,0)');for(const c of policy.cells)insert.run(c.id,c.initial);}
export function readMulti(db,policy){
 const rows=db.prepare('SELECT id,value,version FROM state_cells ORDER BY id').all();
 if(rows.length!==policy.cells.length)throw Error('state cell set mismatch');
 const values=new Map();
 for(let i=0;i<rows.length;i++){const c=policy.cells[i],r=rows[i];if(r.id!==c.id)throw Error('state cell identity mismatch');values.set(c.id,rowValue(c,r));}
 checkInvariants(policy,values);return values;
}
function requestShape(request,op){
 shape(request,['requestId','operation','expectedVersions','param']);
 if(!validId(request.requestId)||request.operation!==op.id||!Array.isArray(request.expectedVersions)||request.expectedVersions.length!==op.updates.length||request.expectedVersions.some(x=>!ver(x))||!i32(request.param))fail('invalid_request','invalid multi-state invocation');
}
function calculate(policy,op,request,values,execute){
 const old=op.updates.map(u=>values.get(u.cell));
 if(old.some((v,i)=>!v||v.version!==request.expectedVersions[i]))fail('state_conflict','stale state version');
 if(old.some(v=>v.version===Number.MAX_SAFE_INTEGER))fail('resource','state version exhausted');
 const args=[...old.map(v=>v.value),request.param];
 const changes=op.updates.map((u,i)=>{
  const c=policy.cells.find(c=>c.id===u.cell),v=execute(u.transition,args);
  if(!i32(v)||v<c.min||v>c.max)fail('invariant','transition violates cell invariant');
  return {cell:u.cell,oldValue:old[i].value,value:v,version:old[i].version+1};
 });
 const next=new Map(values);for(const r of changes)next.set(r.cell,{id:r.cell,value:r.value,version:r.version});checkInvariants(policy,next);
 return {changes,next};
}
function receipt(request,generation,changes,replayed){return {requestId:request.requestId,operation:request.operation,generation,changes:changes.map(c=>({...c})),replayed};}
export class MultiSession{
 #db;#policy;#grants;#head;#checkPin;#execute;#beforeCommit;#closed=false;#checkHost;#afterWrite;
 constructor(db,policy,grants,{head,checkPin,execute,beforeCommit,afterWrite,ensureOpen=()=>{}}){
  this.#db=db;this.#policy=policy;this.#head=head;this.#checkPin=checkPin;this.#execute=execute;this.#beforeCommit=beforeCommit;this.#checkHost=ensureOpen;this.#afterWrite=afterWrite;
  shape(grants,['read','invoke']);if(!Array.isArray(grants.read)||!Array.isArray(grants.invoke)||grants.read.length>MAX||grants.invoke.length>MAX)throw Error('invalid grants');
  const reads=new Set(grants.read),invokes=new Set(grants.invoke);
  if(reads.size!==grants.read.length||invokes.size!==grants.invoke.length||[...reads].some(id=>!policy.cells.some(c=>c.id===id))||[...invokes].some(id=>!policy.operations.some(o=>o.id===id)))throw Error('unknown or duplicate capability');
  this.#grants={reads,invokes};Object.freeze(this);
 }
 close(){this.#closed=true;}
 #ensureOpen(){if(this.#closed)fail('closed','state session closed');this.#checkHost();}
 read(ids){
  this.#ensureOpen();
  if(!Array.isArray(ids)||!ids.length||ids.length>MAX||new Set(ids).size!==ids.length||ids.some(id=>!this.#grants.reads.has(id)))fail('forbidden','state read not granted');
  this.#db.exec('BEGIN');try{const generation=this.#head(),values=readMulti(this.#db,this.#policy);const out={generation,cells:ids.map(id=>({...values.get(id)}))};this.#db.exec('COMMIT');return out;}catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
 }
 invoke(pin,request){
  this.#ensureOpen();
  if(!this.#grants.invokes.has(request?.operation))fail('forbidden','state operation not granted');
  const op=this.#policy.operations.find(o=>o.id===request.operation);requestShape(request,op);
  const identity=this.#checkPin(pin),encoded=canonical(request);
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const previous=this.#db.prepare('SELECT * FROM multi_receipts WHERE request_id=?').get(request.requestId);
   if(previous){
    if(previous.generation!==identity.generation||previous.request!==encoded)fail('idempotency_conflict','request identity already used');
    const changes=JSON.parse(previous.result);this.#db.exec('COMMIT');return receipt(request,identity.generation,changes,true);
   }
   const head=this.#head();if(head!==identity.generation)throw new Conflict(identity.generation,head);
   const values=readMulti(this.#db,this.#policy),{changes}=calculate(this.#policy,op,request,values,(id,args)=>this.#execute(pin,id,args));
   const put=this.#db.prepare('UPDATE state_cells SET value=?,version=? WHERE id=? AND version=?');
   for(const c of changes)if(put.run(c.value,c.version,c.cell,c.version-1).changes!==1)fail('state_conflict','compare-and-swap failed');
   this.#db.prepare('INSERT INTO multi_receipts(request_id,generation,request,result) VALUES(?,?,?,?)').run(request.requestId,identity.generation,encoded,canonical(changes));
   this.#afterWrite?.({request,identity,op,values,changes,execute:(id,args)=>this.#execute(pin,id,args)});
   this.#beforeCommit?.();this.#db.exec('COMMIT');return receipt(request,identity.generation,changes,false);
  }catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
 }
}
export function auditMulti(db,policy,read,{auditEffects}={}){
 db.exec('BEGIN');try{
  const actual=readMulti(db,policy),ops=new Map(policy.operations.map(o=>[o.id,o]));
  let values=new Map(policy.cells.map(c=>[c.id,{id:c.id,value:c.initial,version:0}])),count=0;
  for(const row of db.prepare('SELECT s.*,r.generation AS known_generation FROM multi_receipts s LEFT JOIN revisions r ON r.generation=s.generation ORDER BY s.seq').iterate()){
   const request=JSON.parse(row.request),op=ops.get(request.operation);if(!op||row.seq!==count+1||row.request_id!==request.requestId||row.known_generation!==row.generation||!ver(row.generation)||row.generation<1||canonical(request)!==row.request)throw Error('invalid state ledger row');
   requestShape(request,op);
   const {changes,next}=calculate(policy,op,request,values,(id,args)=>{
    const n=read(id),spec=readContract(n.interface,n.contract);
    if(args.some((x,i)=>x<spec.inputs[i][0]||x>spec.inputs[i][1]))throw Error('state receipt precondition mismatch');
    return Number(spec.affine[0]+args.reduce((s,x,i)=>s+BigInt(x)*spec.affine[i+1],0n));
   });
   if(canonical(changes)!==row.result)throw Error('state receipt functional mismatch');
   values=next;count++;
  }
  for(const [id,r] of actual){const expected=values.get(id);if(!expected||expected.value!==r.value||expected.version!==r.version)throw Error('state head/receipt chain mismatch');}
  const effects=auditEffects?.();db.exec('COMMIT');return {cells:[...actual.values()],receipts:count,...(effects?{effects}:{})};
 }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
}
