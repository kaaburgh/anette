// Trusted outbox adapter. No external I/O inside Wasm or the state transaction.
// At-least-once delivery; exactly-once external effect requires sink-side deduplication.
import {createHash,randomBytes} from 'node:crypto';
import {readContract} from '../e005/proof.mjs';
import {validateMultiPolicy} from '../e008b/multi.mjs';
export const OUTBOX_POLICY='transactional-outbox-v1';
const MAX=64,MAX_EFFECTS=8,MAX_LEASE_MS=300000;
const validId=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(x);
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const i32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const nonnegative=x=>Number.isSafeInteger(x)&&x>=0;
const sort=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const shape=(x,keys)=>{if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).sort().join(',')!==keys.slice().sort().join(','))throw Error('invalid outbox object shape');};
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validateOutboxPolicy(input,read,{restore=false}={}){
 shape(input,['cells','operations','invariants','effects',...(restore?['namespace']:[])]);
 const namespace=restore?input.namespace:randomBytes(16).toString('hex');
 if(!hex(namespace,32)||!Array.isArray(input.effects)||!input.effects.length||input.effects.length>MAX||!Array.isArray(input.operations))throw Error('invalid outbox policy');
 const effects=new Map(),ops=new Map();
 for(const e of input.effects){
  shape(e,['id','min','max']);if(!validId(e.id)||effects.has(e.id)||!i32(e.min)||!i32(e.max)||e.min>e.max)throw Error('invalid effect contract');effects.set(e.id,{...e});
 }
 for(const op of input.operations){
  shape(op,['id','updates','effects']);if(!Array.isArray(op.effects)||op.effects.length>MAX_EFFECTS||ops.has(op.id))throw Error('invalid operation effects');
  ops.set(op.id,op);
 }
 const policy=validateMultiPolicy({cells:input.cells,invariants:input.invariants,operations:input.operations.map(({id,updates})=>({id,updates}))},read);
 for(const op of policy.operations){
  const first=read(op.updates[0].transition),inputs=readContract(first.interface,first.contract).inputs;
  op.effects=ops.get(op.id).effects.map(e=>{
   shape(e,['effect','transition']);const target=effects.get(e.effect);if(!target||!validId(e.transition))throw Error('unknown effect contract');
   const n=read(e.transition),spec=readContract(n.interface,n.contract);
   if(!equal(spec.inputs,inputs)||spec.output[0]<target.min||spec.output[1]>target.max)throw Error('effect transition incompatible with operation contract');
   return {...e};
  });
 }
 return {...policy,effects:[...effects.values()].sort(sort),namespace};
}
export function createOutboxSchema(db){
 db.exec("CREATE TABLE outbox(delivery_key TEXT PRIMARY KEY,request_id TEXT NOT NULL REFERENCES multi_receipts(request_id),ordinal INTEGER NOT NULL,effect TEXT NOT NULL,payload INTEGER NOT NULL,generation INTEGER NOT NULL REFERENCES revisions(generation),status TEXT NOT NULL CHECK(status IN ('pending','leased','delivered')),attempts INTEGER NOT NULL CHECK(attempts>=0),lease_token TEXT,lease_until INTEGER,delivered_at INTEGER,UNIQUE(request_id,ordinal)); CREATE INDEX outbox_status ON outbox(status,effect);");
}
function deliveryKey(policy,id,ordinal){return createHash('sha256').update('anette-outbox-v1\0'+policy.namespace+'\0'+id+'\0'+ordinal).digest('hex');}
export function enqueueEffects(db,policy,{request,identity,op,values,execute}){
 const args=[...op.updates.map(u=>values.get(u.cell).value),request.param];
 const put=db.prepare("INSERT INTO outbox(delivery_key,request_id,ordinal,effect,payload,generation,status,attempts) VALUES(?,?,?,?,?,?,'pending',0)");
 for(const [ordinal,e] of op.effects.entries()){
  const contract=policy.effects.find(x=>x.id===e.effect),payload=execute(e.transition,args);
  if(!i32(payload)||payload<contract.min||payload>contract.max)fail('invariant','effect payload violates contract');
  put.run(deliveryKey(policy,request.requestId,ordinal),request.requestId,ordinal,e.effect,payload,identity.generation);
 }
}
function checkDelivery(row){
 if(!nonnegative(row.attempts))throw Error('invalid delivery attempts');
 switch(row.status){
 case 'pending':if(row.lease_token!==null||row.lease_until!==null||row.delivered_at!==null)throw Error('invalid pending effect');break;
 case 'leased':if(!row.attempts||!hex(row.lease_token,32)||!nonnegative(row.lease_until)||row.delivered_at!==null)throw Error('invalid leased effect');break;
 case 'delivered':if(!row.attempts||!hex(row.lease_token,32)||row.lease_until!==null||!nonnegative(row.delivered_at))throw Error('invalid delivered effect');break;
 default:throw Error('invalid effect status');
 }
}
export function auditOutbox(db,policy,read){
 const ops=new Map(policy.operations.map(o=>[o.id,o])),counts={pending:0,leased:0,delivered:0},get=db.prepare('SELECT * FROM outbox WHERE request_id=? ORDER BY ordinal');
 let total=0;
 for(const receipt of db.prepare('SELECT * FROM multi_receipts ORDER BY seq').iterate()){
  const request=JSON.parse(receipt.request),changes=JSON.parse(receipt.result),op=ops.get(request.operation),rows=get.all(request.requestId);
  if(!op||rows.length!==op.effects.length)throw Error('outbox receipt cardinality mismatch');
  const args=[...changes.map(c=>c.oldValue),request.param];
  for(let i=0;i<rows.length;i++){
   const r=rows[i],e=op.effects[i],n=read(e.transition),spec=readContract(n.interface,n.contract);
   if(args.some((x,j)=>x<spec.inputs[j][0]||x>spec.inputs[j][1]))throw Error('outbox precondition mismatch');
   const payload=Number(spec.affine[0]+args.reduce((s,x,j)=>s+BigInt(x)*spec.affine[j+1],0n));
   if(r.delivery_key!==deliveryKey(policy,request.requestId,i)||r.ordinal!==i||r.effect!==e.effect||r.payload!==payload||r.generation!==receipt.generation)throw Error('outbox payload or identity mismatch');
   checkDelivery(r);counts[r.status]++;total++;
  }
 }
 if(db.prepare('SELECT count(*) AS n FROM outbox').get().n!==total)throw Error('orphaned outbox effect');
 return {total,...counts};
}
function item(r){return {deliveryKey:r.delivery_key,requestId:r.request_id,ordinal:r.ordinal,effect:r.effect,payload:r.payload,generation:r.generation,attempt:r.attempts,leaseToken:r.lease_token,leaseUntil:r.lease_until};}
export class EffectSession{
 #db;#grants;#clock;#closed=false;#checkHost;
 constructor(db,policy,grants,{clock=Date.now,ensureOpen=()=>{}}={}){
  shape(grants,['deliver']);if(!Array.isArray(grants.deliver)||grants.deliver.length>MAX||new Set(grants.deliver).size!==grants.deliver.length||grants.deliver.some(id=>!policy.effects.some(e=>e.id===id)))throw Error('invalid delivery grants');
  if(typeof clock!=='function')throw Error('invalid trusted clock');
  this.#db=db;this.#grants=new Set(grants.deliver);this.#clock=clock;this.#checkHost=ensureOpen;Object.freeze(this);
 }
 close(){this.#closed=true;}
 #ensureOpen(){if(this.#closed)fail('closed','effect session closed');this.#checkHost();}
 #now(){const n=this.#clock();if(!nonnegative(n)||n>Number.MAX_SAFE_INTEGER-MAX_LEASE_MS)throw Error('invalid trusted clock');return n;}
 #tx(fn){this.#ensureOpen();this.#db.exec('BEGIN IMMEDIATE');try{const result=fn();this.#db.exec('COMMIT');return result;}catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}}
 claim({leaseMs=30000}={}){
  this.#ensureOpen();
  if(!Number.isSafeInteger(leaseMs)||leaseMs<1||leaseMs>MAX_LEASE_MS)fail('invalid_request','invalid lease duration');
  const grants=[...this.#grants];if(!grants.length)return null;
  return this.#tx(()=>{
   const now=this.#now(),r=this.#db.prepare("SELECT o.* FROM outbox o JOIN multi_receipts r ON r.request_id=o.request_id WHERE o.effect IN ("+grants.map(()=>'?').join(',')+") AND (o.status='pending' OR (o.status='leased' AND o.lease_until<=?)) ORDER BY r.seq,o.ordinal LIMIT 1").get(...grants,now);
   if(!r)return null;checkDelivery(r);if(r.attempts===Number.MAX_SAFE_INTEGER)fail('resource','delivery attempts exhausted');
   const token=randomBytes(16).toString('hex'),until=now+leaseMs;
   this.#db.prepare("UPDATE outbox SET status='leased',attempts=attempts+1,lease_token=?,lease_until=? WHERE delivery_key=?").run(token,until,r.delivery_key);
   return item({...r,status:'leased',attempts:r.attempts+1,lease_token:token,lease_until:until});
  });
 }
 #find(key,token){
  if(!hex(key,64)||!hex(token,32))fail('invalid_request','invalid delivery identity');
  const r=this.#db.prepare('SELECT * FROM outbox WHERE delivery_key=?').get(key);
  if(!r||!this.#grants.has(r.effect))fail('forbidden','delivery not granted');
  checkDelivery(r);if(r.lease_token!==token)fail('lease_conflict','delivery lease no longer owned');return r;
 }
 ack(key,token){
  return this.#tx(()=>{
   const r=this.#find(key,token);if(r.status==='delivered')return {delivered:true,replayed:true};
   const now=this.#now();if(r.status!=='leased'||r.lease_until<=now)fail('lease_conflict','delivery lease expired');
   this.#db.prepare("UPDATE outbox SET status='delivered',lease_until=NULL,delivered_at=? WHERE delivery_key=?").run(now,key);return {delivered:true,replayed:false};
  });
 }
 release(key,token){
  return this.#tx(()=>{
   const r=this.#find(key,token);if(r.status!=='leased'||r.lease_until<=this.#now())fail('lease_conflict','delivery lease expired');
   this.#db.prepare("UPDATE outbox SET status='pending',lease_token=NULL,lease_until=NULL WHERE delivery_key=?").run(key);return {released:true};
  });
 }
}
