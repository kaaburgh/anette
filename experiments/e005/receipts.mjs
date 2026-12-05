// Trusted local cache authority, not a proof format or remote attestation.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
const VERSION='anette-e005-affine-checker-v1/concrete-interpreter-v1/receipt-v1';
const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export function certificateDigest(c){
 if(!Array.isArray(c))throw Error('invalid certificate receipt input');
 return createHash('sha256').update(JSON.stringify(c)).digest('hex');
}
export class ReceiptAuthority{
 #key;#epoch;#scope;
 constructor(key,epoch){
  if(!(key instanceof Uint8Array)||key.length!==32)throw Error('receipt key must be 32 bytes');
  if(typeof epoch!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(epoch))throw Error('invalid receipt epoch');
  this.#key=Buffer.from(key);this.#epoch=epoch;this.#scope=this.#mac(['scope',VERSION,epoch]);
 }
 get scope(){return this.#scope;}
 #mac(parts){return createHmac('sha256',this.#key).update(JSON.stringify(parts)).digest('hex');}
 #valid(kind,artifact,witness){return digest(artifact)&&((kind==='verify'&&digest(witness))||(kind==='test'&&witness===''));}
 // Trusted verifier only; anyone with this authority/key is inside the TCB.
 issue(kind,artifact,witness=''){
  if(!this.#valid(kind,artifact,witness))throw Error('invalid receipt fields');
  return Object.freeze({scope:this.#scope,kind,artifact,witness,mac:this.#mac([VERSION,this.#epoch,kind,artifact,witness])});
 }
 matches(receipt,kind,artifact,witness=''){
  if(!this.#valid(kind,artifact,witness)||!receipt||Object.keys(receipt).length!==5||receipt.scope!==this.#scope||receipt.kind!==kind||receipt.artifact!==artifact||receipt.witness!==witness||!digest(receipt.mac))return false;
  const expected=this.#mac([VERSION,this.#epoch,kind,artifact,witness]);return timingSafeEqual(Buffer.from(receipt.mac,'hex'),Buffer.from(expected,'hex'));
 }
}
