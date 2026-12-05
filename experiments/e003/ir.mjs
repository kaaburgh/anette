// E003a experimental IR, not Anette's language specification.
const MAX_BYTES=8192,MAX_DEPTH=64,MAX_NODES=1024,MAX_COST=100000,MAX_ARITY=8;
const ident=/^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
const number=/^-?(?:0|[1-9][0-9]*)$/;
const OPS={add:[0x6a,'i32','i32',2,'i32.add'],sub:[0x6b,'i32','i32',2,'i32.sub'],mul:[0x6c,'i32','i32',2,'i32.mul'],and:[0x71,'i32','i32',2,'i32.and'],or:[0x72,'i32','i32',2,'i32.or'],xor:[0x73,'i32','i32',2,'i32.xor'],shl:[0x74,'i32','i32',2,'i32.shl'],shr_s:[0x75,'i32','i32',2,'i32.shr_s'],shr_u:[0x76,'i32','i32',2,'i32.shr_u'],rotl:[0x77,'i32','i32',2,'i32.rotl'],rotr:[0x78,'i32','i32',2,'i32.rotr'],clz:[0x67,'i32','i32',1,'i32.clz'],ctz:[0x68,'i32','i32',1,'i32.ctz'],popcnt:[0x69,'i32','i32',1,'i32.popcnt'],eq:[0x46,'i32','bool',2,'i32.eq'],ne:[0x47,'i32','bool',2,'i32.ne'],lt_s:[0x48,'i32','bool',2,'i32.lt_s'],lt_u:[0x49,'i32','bool',2,'i32.lt_u'],gt_s:[0x4a,'i32','bool',2,'i32.gt_s'],gt_u:[0x4b,'i32','bool',2,'i32.gt_u'],le_s:[0x4c,'i32','bool',2,'i32.le_s'],le_u:[0x4d,'i32','bool',2,'i32.le_u'],ge_s:[0x4e,'i32','bool',2,'i32.ge_s'],ge_u:[0x4f,'i32','bool',2,'i32.ge_u'],andb:[0x71,'bool','bool',2,'i32.and'],orb:[0x72,'bool','bool',2,'i32.or'],not:[0x45,'bool','bool',1,'i32.eqz']};
const reserved=new Set(['fn','if','let','fold','true','false',...Object.keys(OPS)]);
export class Rejected extends Error{constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new Rejected(code,message);};
function parseS(source){const re=/\s+|\(|\)|[^\s()]+/y,tokens=[];let i=0;while(i<source.length){re.lastIndex=i;const m=re.exec(source);if(!m)fail('syntax','invalid character at '+i);i=re.lastIndex;if(!/^\s+$/.test(m[0])){if(m[0]!=='('&&m[0]!==')'&&!ident.test(m[0])&&!number.test(m[0]))fail('syntax','invalid token '+m[0]);tokens.push(m[0]);}}let pos=0;function read(depth){if(depth>MAX_DEPTH)fail('limit','nesting');const t=tokens[pos++];if(t===undefined||t===')')fail('syntax','unexpected token');if(t!=='(')return t;const a=[];while(tokens[pos]!==')'){if(pos>=tokens.length)fail('syntax','unclosed list');a.push(read(depth+1));}pos++;return a;}const a=read(0);if(pos!==tokens.length)fail('syntax','trailing input');return a;}
function normalize(a){let nodes=0;function walk(x,d){if(++nodes>MAX_NODES||d>MAX_DEPTH)fail('limit','AST size/depth');if(Array.isArray(x))return x.map(y=>walk(y,d+1));if(typeof x==='string')return x;if(typeof x==='number'&&Number.isSafeInteger(x))return String(x);fail('syntax','AST atom must be string or integer');}return walk(a,0);}
function parse(source,format){if(typeof source!=='string'||Buffer.byteLength(source)>MAX_BYTES)fail('limit','source bytes');if(format==='sexpr')return normalize(parseS(source));if(format==='json'){let a;try{a=JSON.parse(source);}catch{fail('syntax','invalid JSON');}return normalize(a);}fail('format','unknown format');}
function int32(s){if(typeof s!=='string'||!number.test(s))fail('literal','expected integer');const v=BigInt(s);if(v< -2147483648n||v>4294967295n)fail('literal','i32 out of range');return Number(BigInt.asIntN(32,v));}
function uleb(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function sleb(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const sec=(id,b)=>[id,...uleb(b.length),...b];const ins=(t,...b)=>({t,b});const c=n=>ins('i32.const '+n,0x41,...sleb(n));const get=n=>ins('local.get '+n,0x20,...uleb(n));const set=n=>ins('local.set '+n,0x21,...uleb(n));
const atom=x=>number.test(x)?Number(x):x;
function asJSON(x){return Array.isArray(x)?x.map(asJSON):atom(x);}
export function compile(source,arity,format='sexpr'){
  if(!Number.isInteger(arity)||arity<0||arity>MAX_ARITY)fail('signature','arity limit');
  const ast=parse(source,format);if(!Array.isArray(ast)||ast.length!==3||ast[0]!=='fn'||!Array.isArray(ast[1])||ast[1].length!==arity)fail('signature','expected (fn (parameters) expression)');
  let locals=0;const used=new Set(),env=new Map();const alloc=()=>arity+locals++;
  function bind(name,type,index,scope){if(typeof name!=='string'||!ident.test(name)||reserved.has(name)||used.has(name))fail('binding','invalid or duplicate name '+String(name));used.add(name);scope.set(name,{type,index});}
  ast[1].forEach((n,i)=>bind(n,'i32',i,env));
  function result(type,code,cost){if(cost>MAX_COST)fail('limit','static operation budget');return {type,code,cost};}
  function need(v,t){if(v.type!==t)fail('type','expected '+t+', got '+v.type);return v;}
  function expr(x,scope){
    if(typeof x==='string'){
      if(number.test(x))return result('i32',[c(int32(x))],1);
      if(x==='true'||x==='false')return result('bool',[c(x==='true'?1:0)],1);
      const v=scope.get(x);if(!v)fail('binding','unknown value '+x);return result(v.type,[get(v.index)],1);
    }
    if(!Array.isArray(x)||typeof x[0]!=='string')fail('syntax','expected operation');const op=x[0];
    if(op==='if'){
      if(x.length!==4)fail('arity','if');const cond=need(expr(x[1],scope),'bool'),a=expr(x[2],scope),b=need(expr(x[3],scope),a.type);
      return result(a.type,[...cond.code,ins('if (result i32)',0x04,0x7f),...a.code,ins('else',0x05),...b.code,ins('end',0x0b)],cond.cost+Math.max(a.cost,b.cost)+3);
    }
    if(op==='let'){
      if(x.length!==4)fail('arity','let');const value=expr(x[2],scope),index=alloc(),nested=new Map(scope);bind(x[1],value.type,index,nested);const body=expr(x[3],nested);
      return result(body.type,[...value.code,set(index),...body.code],value.cost+body.cost+1);
    }
    if(op==='fold'){
      if(x.length!==6||!Array.isArray(x[4])||x[4].length!==2)fail('arity','fold');const limit=int32(x[2]);if(limit<0||limit>256)fail('limit','fold bound must be 0..256');
      const count=need(expr(x[1],scope),'i32'),init=need(expr(x[3],scope),'i32'),ci=alloc(),ai=alloc(),ii=alloc(),nested=new Map(scope);bind(x[4][0],'i32',ai,nested);bind(x[4][1],'i32',ii,nested);const body=need(expr(x[5],nested),'i32');
      const code=[...count.code,set(ci),...init.code,set(ai),c(0),set(ii),ins('block',0x02,0x40),ins('loop',0x03,0x40),get(ii),get(ci),ins('i32.ge_u',0x4f),ins('br_if 1',0x0d,1),get(ii),c(limit),ins('i32.ge_u',0x4f),ins('br_if 1',0x0d,1),...body.code,set(ai),get(ii),c(1),ins('i32.add',0x6a),set(ii),ins('br 0',0x0c,0),ins('end',0x0b),ins('end',0x0b),get(ai)];
      return result('i32',code,count.cost+init.cost+20+limit*(body.cost+20));
    }
    if(!Object.hasOwn(OPS,op))fail('operation','unknown operation '+op);const [opcode,inType,outType,n,wat]=OPS[op];if(x.length!==n+1)fail('arity',op);const args=x.slice(1).map(a=>need(expr(a,scope),inType));return result(outType,[...args.flatMap(a=>a.code),ins(wat,opcode)],1+args.reduce((s,a)=>s+a.cost,0));
  }
  const root=need(expr(ast[2],env),'i32');const body=[...(locals?[1,...uleb(locals),0x7f]:[0]),...root.code.flatMap(x=>x.b),0x0b];
  const bytes=Uint8Array.from([0,97,115,109,1,0,0,0,...sec(1,[1,0x60,...uleb(arity),...Array(arity).fill(0x7f),1,0x7f]),...sec(3,[1,0]),...sec(7,[1,3,114,117,110,0,0]),...sec(10,[1,...uleb(body.length),...body])]);
  if(!WebAssembly.validate(bytes))throw Error('internal lowering bug');
  const wat='(module (func (export "run")'+(arity?' (param '+Array(arity).fill('i32').join(' ')+')':'')+' (result i32)'+(locals?' (local '+Array(locals).fill('i32').join(' ')+')':'')+' '+root.code.map(x=>x.t).join(' ')+'))\n';
  return {bytes,wat,json:JSON.stringify(asJSON(ast))+'\n',cost:root.cost,locals};
}
