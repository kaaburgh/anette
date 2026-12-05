// Independent structural translation validator for the E007 affine subset.
// It decodes the artifact and checks actual instructions, not a second emission.
const bad=message=>{throw Error('translation mismatch: '+message);};
const equal=(a,b,label)=>{if(a!==b)bad(label+' expected '+b+' got '+a);};
class Reader{
 #b;#i=0;
 constructor(bytes){this.#b=Buffer.from(bytes);}
 get remaining(){return this.#b.length-this.#i;}
 take(n){if(!Number.isSafeInteger(n)||n<0||n>this.remaining)bad('truncated field');const b=this.#b.subarray(this.#i,this.#i+n);this.#i+=n;return b;}
 byte(){return this.take(1)[0];}
 u32(){let value=0;for(let i=0;i<5;i++){const b=this.byte();value+=(b&127)*2**(i*7);if(!(b&128)){if(value>0xffffffff)bad('u32 overflow');return value;}}bad('unterminated u32');}
 i32(){let value=0n;for(let i=0;i<5;i++){const b=this.byte();value|=BigInt(b&127)<<BigInt(i*7);if(!(b&128)){if(b&64)value-=1n<<BigInt((i+1)*7);if(value< -2147483648n||value>2147483647n)bad('i32 overflow');return Number(value);}}bad('unterminated i32');}
 name(){try{return new TextDecoder('utf-8',{fatal:true}).decode(this.take(this.u32()));}catch{bad('invalid name');}}
 expectByte(x,label){equal(this.byte(),x,label);}
 expectU32(x,label){equal(this.u32(),x,label);}
 end(label){equal(this.remaining,0,label+' trailing bytes');}
 section(id){this.expectByte(id,'section ID');return new Reader(this.take(this.u32()));}
}
function records(nodes){
 if(!Array.isArray(nodes)||nodes.length===0)bad('empty layout');
 const index=new Map(),types=new Map();nodes.forEach((n,i)=>{if(index.has(n.id))bad('duplicate component');index.set(n.id,i);types.set(n.id,n.interface.params);});return {nodes,index,types};
}
function parseTypes(r,expected){
 const s=r.section(1),arity=s.u32(),unique=[...new Set(expected)].sort((a,b)=>a-b);
 equal(arity,unique.length,'type count');
 const types=[];
 for(let i=0;i<arity;i++){s.expectByte(0x60,'function type');const n=s.u32();equal(n,unique[i],'parameter count');for(let j=0;j<n;j++)s.expectByte(0x7f,'parameter type');s.expectU32(1,'result count');s.expectByte(0x7f,'result type');types.push(n);}
 s.end('type section');return types;
}
function sig(s,types,n){const i=s.u32();equal(types[i],n,'signature arity');}
function code(r,node,l,types,dev){
 const body=new Reader(r.take(r.u32())),ops=node.implementation.ops,offset=dev?1:0;
 if(ops.length){body.expectU32(1,'local group count');body.expectU32(ops.length,'local count');body.expectByte(0x7f,'local type');}else body.expectU32(0,'local group count');
 const get=i=>{body.expectByte(0x20,'local.get');body.expectU32(i,'local index');};
 const reg=i=>get(i+offset);
 const imm=n=>{body.expectByte(0x41,'i32.const');equal(body.i32(),n,'constant');};
 ops.forEach((o,j)=>{
  switch(o.op){
   case 'const':imm(o.value);break;
   case 'add':case 'sub':reg(o.args[0]);reg(o.args[1]);body.expectByte(o.op==='add'?0x6a:0x6b,'arithmetic opcode');break;
   case 'scale':reg(o.arg);imm(o.factor);body.expectByte(0x6c,'scale opcode');break;
   case 'call':{
    const index=l.index.get(o.callee),arity=l.types.get(o.callee);if(index===undefined||arity!==o.args.length)bad('callee declaration');
    if(dev){
     get(0);o.args.forEach(reg);get(0);imm(index);body.expectByte(0x6a,'slot base addition');body.expectByte(0x11,'call_indirect');sig(body,types,arity+1);body.expectU32(0,'table index');
    }else{o.args.forEach(reg);body.expectByte(0x10,'direct call');body.expectU32(index,'callee index');}break;
   }
   default:bad('unknown IR operation');
  }
  body.expectByte(0x21,'local.set');body.expectU32(node.interface.params+offset+j,'destination local');
 });
 reg(node.implementation.result);body.expectByte(0x0b,'function end');body.end('function body');
}
function header(bytes){if(bytes.length>64*1024*1024)bad('artifact size');const r=new Reader(bytes);if(!r.take(8).equals(Buffer.from([0,97,115,109,1,0,0,0])))bad('Wasm header');return r;}
function checkDev(bytes,node,l){
 const r=header(bytes),expected=[node.interface.params+1];
 for(const o of node.implementation.ops)if(o.op==='call'){const n=l.types.get(o.callee);if(n===undefined)bad('missing callee');expected.push(n+1);}
 const types=parseTypes(r,expected),imp=r.section(2);imp.expectU32(1,'import count');equal(imp.name(),'host','import module');equal(imp.name(),'table','import name');imp.expectByte(1,'import kind');imp.expectByte(0x70,'table element type');imp.expectByte(0,'table limits flags');imp.expectU32(0,'table minimum');imp.end('import');
 const fun=r.section(3);fun.expectU32(1,'function count');sig(fun,types,node.interface.params+1);fun.end('function');
 const exp=r.section(7);exp.expectU32(1,'export count');equal(exp.name(),'run','export name');exp.expectByte(0,'export kind');exp.expectU32(0,'export function');exp.end('export');
 const c=r.section(10);c.expectU32(1,'code count');code(c,node,l,types,true);c.end('code');r.end('module');return true;
}
export function developmentChecker(orderedNodes){const l=records(orderedNodes);return (bytes,node)=>checkDev(bytes,node,l);}
export function checkDevelopment(bytes,node,orderedNodes){return developmentChecker(orderedNodes)(bytes,node);}
export function checkRelease(bytes,orderedNodes){
 const l=records(orderedNodes),r=header(bytes),types=parseTypes(r,orderedNodes.map(n=>n.interface.params)),fun=r.section(3);
 fun.expectU32(orderedNodes.length,'function count');for(const n of orderedNodes)sig(fun,types,n.interface.params);fun.end('function');
 const exp=r.section(7);exp.expectU32(orderedNodes.length,'export count');orderedNodes.forEach((n,i)=>{equal(exp.name(),n.id,'export name');exp.expectByte(0,'export kind');exp.expectU32(i,'export index');});exp.end('export');
 const c=r.section(10);c.expectU32(orderedNodes.length,'code count');for(const n of orderedNodes)code(c,n,l,types,false);c.end('code');r.end('module');return true;
}

export function checkComponent(bytes,node,read){
 const dependencies=node.dependencies.map(d=>read(d.id)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),l={index:new Map(),types:new Map()};
 dependencies.forEach((d,i)=>{if(l.index.has(d.id))bad('duplicate dependency');l.index.set(d.id,i);l.types.set(d.id,d.interface.params);});
 const r=header(bytes),types=parseTypes(r,[node.interface.params,...dependencies.map(d=>d.interface.params)]),imp=r.section(2);
 imp.expectU32(dependencies.length,'import count');
 for(const d of dependencies){equal(imp.name(),'deps','import module');equal(imp.name(),d.id,'import name');imp.expectByte(0,'function import kind');sig(imp,types,d.interface.params);}
 imp.end('imports');const fun=r.section(3);fun.expectU32(1,'function count');sig(fun,types,node.interface.params);fun.end('function');
 const exp=r.section(7);exp.expectU32(1,'export count');equal(exp.name(),'run','export name');exp.expectByte(0,'export kind');exp.expectU32(dependencies.length,'export function');exp.end('export');
 const c=r.section(10);c.expectU32(1,'code count');code(c,node,l,types,false);c.end('code');r.end('module');return true;
}
