// Trusted local filesystem only. Atomic no-clobber publication, no remote trust claim.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
export class DiskCAS{
  #root;
  constructor(root){this.#root=fs.realpathSync(root);if(!fs.statSync(this.#root).isDirectory())throw Error('CAS root must be an existing directory');}
  #path(id){if(typeof id!=='string'||!/^[0-9a-f]{64}$/.test(id))throw Error('invalid digest');return path.join(this.#root,id);}
  get(id){const b=fs.readFileSync(this.#path(id));if(sha(b)!==id)throw Error('artifact corruption '+id);return b;}
  #syncDir(){const fd=fs.openSync(this.#root,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
  put(input){
    const bytes=Buffer.from(input),id=sha(bytes),dest=this.#path(id),tmp=path.join(this.#root,'.tmp-'+randomUUID());
    try{this.get(id);this.#syncDir();return id;}catch(e){if(e.code!=='ENOENT')throw e;}
    let fd;
    try{
      fd=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);fd=undefined;}
      try{fs.linkSync(tmp,dest);}catch(e){if(e.code!=='EEXIST')throw e;this.get(id);}
      fs.unlinkSync(tmp);this.#syncDir();return id;
    }finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}}
  }
}
