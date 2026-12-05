// Trusted local state control plane. No host capabilities inside generated Wasm.
// State mutation is an explicitly authorized invocation of a verified pure transition.
import {readContract} from '../e005/proof.mjs';
import {Conflict} from '../e006/durable.mjs';
export const STATE_POLICY='transactional-i32-state-v1';
const MAX=64,validId=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(x);
const i32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const safeVersion=x=>Number.isSafeInteger(x)&&x>=0;
const sort=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const shape=(x,keys)=>{if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).sort().join(',')!==keys.slice().sort().join(','))throw Error('invalid state object shape');};
class StateError extends Error{constructor(code,message){super(message);this.code=code;}}
const fail=(code,msg)=>{throw new StateError(code,msg);};
export function validateStatePolicy(input,read){
 shape(input,['cells','operations']);
 if(!Array.isArray(input.cells)||!Array.isArray(input.operations)||!input.cells.length||input.cells.length>MAX||!input.operations.length||input.operations.length>MAX)throw Error('invalid state policy size');
 const cells=new Map(),ops=new Map();
 for(const c of input.cells){
  shape(c,['id','min','max','initial']);
  if(!validId(c.id)||cells.has(c.id)||![c.min,c.max,c.initial].every(i32)||c.min>c.initial||c.initial>c.max)throw Error('invalid state cell');
  cells.set(c.id,{...c});
 }
 for(const o of input.operations){
  shape(o,['id','cell','transition']);
  if(!validId(o.id)||ops.has(o.id)||!cells.has(o.cell)||!validId(o.transition))throw Error('invalid state operation');
  const cell=cells.get(o.cell),n=read(o.transition),spec=readContract(n.interface,n.contract);
  // First arg old cell value, second arg explicit caller parameter. Exact
  // affine proof and output interval establish the invariant for all admitted inputs.
  if(spec.inputs.length!==2||spec.inputs[0][0]<cell.min||spec.inputs[0][1]>cell.max||spec.output[0]<cell.min||spec.output[1]>cell.max)throw Error('transition does not preserve state invariant');
  ops.set(o.id,{...o});
 }
 return {cells:[...cells.values()].sort(sort),operations:[...ops.values()].sort(sort)};
}
export function createStateSchema(db){
 db.exec("CREATE TABLE state_cells(id TEXT PRIMARY KEY,value INTEGER NOT NULL,version INTEGER NOT NULL CHECK(version>=0)); CREATE TABLE state_receipts(request_id TEXT PRIMARY KEY,operation TEXT NOT NULL,cell TEXT NOT NULL REFERENCES state_cells(id),generation INTEGER NOT NULL REFERENCES revisions(generation),expected_version INTEGER NOT NULL,param INTEGER NOT NULL,old_value INTEGER NOT NULL,new_value INTEGER NOT NULL,new_version INTEGER NOT NULL,UNIQUE(cell,new_version));");
}
export function initializeState(db,policy){
 const insert=db.prepare('INSERT INTO state_cells(id,value,version) VALUES(?,?,0)');
 for(const c of policy.cells)insert.run(c.id,c.initial);
}
export function auditState(db,policy){
 // Cheap cold-pin check. Full append-only receipt-chain audit is explicit below.
 const rows=db.prepare('SELECT id,value,version FROM state_cells ORDER BY id').all();
 if(rows.length!==policy.cells.length)throw Error('state cell set mismatch');
 for(let i=0;i<rows.length;i++){
  const r=rows[i],c=policy.cells[i];
  if(r.id!==c.id||!i32(r.value)||r.value<c.min||r.value>c.max||!safeVersion(r.version))throw Error('state invariant violation');
 }
 return rows.map(r=>({...r}));
}
export function auditStateLedger(db,policy,read){
 db.exec('BEGIN');
 try{
  const current=auditState(db,policy),ops=new Map(policy.operations.map(o=>[o.id,o])),specs=new Map(policy.operations.map(o=>{const n=read(o.transition);return [o.id,readContract(n.interface,n.contract)];}));
  const last=new Map(policy.cells.map(c=>[c.id,{value:c.initial,version:0}]));
  let receipts=0;
  for(const r of db.prepare('SELECT s.*,r.generation AS known_generation FROM state_receipts s LEFT JOIN revisions r ON r.generation=s.generation ORDER BY s.cell,s.new_version').iterate()){
   const op=ops.get(r.operation),prev=last.get(r.cell),spec=specs.get(r.operation);
   if(!op||op.cell!==r.cell||!prev||!validId(r.request_id)||!safeVersion(r.generation)||r.generation<1||r.known_generation!==r.generation||r.expected_version!==prev.version||r.new_version!==prev.version+1||!safeVersion(r.new_version)||r.old_value!==prev.value||!i32(r.param)||!i32(r.new_value))throw Error('state receipt chain mismatch');
   const args=[r.old_value,r.param];if(args.some((x,i)=>x<spec.inputs[i][0]||x>spec.inputs[i][1]))throw Error('state receipt precondition mismatch');
   const expected=spec.affine[0]+spec.affine[1]*BigInt(args[0])+spec.affine[2]*BigInt(args[1]);
   if(expected!==BigInt(r.new_value))throw Error('state receipt functional mismatch');
   last.set(r.cell,{value:r.new_value,version:r.new_version});receipts++;
  }
  for(const r of current){const prev=last.get(r.id);if(r.value!==prev.value||r.version!==prev.version)throw Error('state head/receipt chain mismatch');}
  db.exec('COMMIT');return {cells:current,receipts};
 }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
}
export class StateSession{
 #db;#policy;#grants;#head;#checkPin;#execute;#beforeCommit;#closed=false;#checkHost;
 constructor(db,policy,grants,{head,checkPin,execute,beforeCommit,ensureOpen=()=>{}}){
  this.#db=db;this.#policy=policy;this.#head=head;this.#checkPin=checkPin;this.#execute=execute;this.#beforeCommit=beforeCommit;this.#checkHost=ensureOpen;
  shape(grants,['read','invoke']);
  if(!Array.isArray(grants.read)||!Array.isArray(grants.invoke)||grants.read.length>MAX||grants.invoke.length>MAX)throw Error('invalid capability grants');
  const reads=new Set(grants.read),invokes=new Set(grants.invoke);
  if(reads.size!==grants.read.length||invokes.size!==grants.invoke.length||[...reads].some(id=>!policy.cells.some(c=>c.id===id))||[...invokes].some(id=>!policy.operations.some(o=>o.id===id)))throw Error('unknown or duplicate capability');
  this.#grants={reads,invokes};Object.freeze(this);
 }
 close(){this.#closed=true;}
 #ensureOpen(){if(this.#closed)fail('closed','state session closed');this.#checkHost();}
 read(id){
  this.#ensureOpen();
  if(!this.#grants.reads.has(id))fail('forbidden','state read not granted');
  const r=this.#db.prepare('SELECT c.id,c.value,c.version,h.generation FROM state_cells c CROSS JOIN head h WHERE c.id=? AND h.id=1').get(id);
  const c=this.#policy.cells.find(c=>c.id===id);if(!r||!i32(r.value)||r.value<c.min||r.value>c.max||!safeVersion(r.version))throw Error('invalid persisted state');return {...r};
 }
 invoke(pin,request){
  this.#ensureOpen();
  // The host gives the session explicit operation authority. No arbitrary cell
  // address, raw transition function, SQL, external callback or effect is accepted.
  shape(request,['requestId','operation','expectedVersion','param']);
  const {requestId,operation,expectedVersion,param}=request;
  if(!validId(requestId)||!safeVersion(expectedVersion)||!i32(param))fail('invalid_request','invalid state invocation');
  if(!this.#grants.invokes.has(operation))fail('forbidden','state operation not granted');
  const op=this.#policy.operations.find(o=>o.id===operation),cell=this.#policy.cells.find(c=>c.id===op.cell);
  const identity=this.#checkPin(pin); // authentic project pin; bound policy identity
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const previous=this.#db.prepare('SELECT * FROM state_receipts WHERE request_id=?').get(requestId);
   if(previous){
    if(previous.operation!==operation||previous.generation!==identity.generation||previous.expected_version!==expectedVersion||previous.param!==param)fail('idempotency_conflict','request identity already used');
    this.#db.exec('COMMIT');return receipt(previous,true);
   }
   const head=this.#head();
   if(head!==identity.generation)throw new Conflict(identity.generation,head);
   const r=this.#db.prepare('SELECT value,version FROM state_cells WHERE id=?').get(cell.id);
   if(!r||!i32(r.value)||r.value<cell.min||r.value>cell.max||!safeVersion(r.version))throw Error('invalid persisted state');
   if(r.version!==expectedVersion)fail('state_conflict','stale state version '+expectedVersion+'; current '+r.version);
   if(r.version===Number.MAX_SAFE_INTEGER)fail('resource','state version exhausted');
   const next=this.#execute(pin,op.transition,[r.value,param]);
   if(!i32(next)||next<cell.min||next>cell.max)fail('invariant','transition violates state invariant');
   const version=r.version+1;
   if(this.#db.prepare('UPDATE state_cells SET value=?,version=? WHERE id=? AND version=?').run(next,version,cell.id,r.version).changes!==1)fail('state_conflict','compare-and-swap failed');
   const row={request_id:requestId,operation,cell:cell.id,generation:identity.generation,expected_version:expectedVersion,param,old_value:r.value,new_value:next,new_version:version};
   this.#db.prepare('INSERT INTO state_receipts(request_id,operation,cell,generation,expected_version,param,old_value,new_value,new_version) VALUES(?,?,?,?,?,?,?,?,?)').run(requestId,operation,cell.id,identity.generation,expectedVersion,param,r.value,next,version);
   this.#beforeCommit?.();this.#db.exec('COMMIT');return receipt(row,false);
  }catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
 }
}
function receipt(r,replayed){return Object.freeze({requestId:r.request_id,operation:r.operation,cell:r.cell,generation:r.generation,oldValue:r.old_value,value:r.new_value,version:r.new_version,replayed});}
