// Public task descriptions plus trusted references; prompts.mjs exports only public fields.
const U=x=>x>>>0,S=x=>x|0;
const rev=x=>{let y=0;for(let i=0;i<32;i++)y=y*2+((x>>>i)&1);return U(y);};
const pop=x=>{let n=0;for(let i=0;i<32;i++)n+=(x>>>i)&1;return n;};
const sat=(v,lo,hi)=>v<lo?lo:v>hi?hi:v;
const task=(id,params,spec,ir,rust,oracle)=>({id,params,spec,ir,rust,oracle});
export const tasks=[
 task('mix',['x','k'],'Return ((x XOR k) * 1664525 + 1013904223) modulo 2^32.','(fn (x k) (add (mul (xor x k) 1664525) 1013904223))','fn run(x:u32,k:u32)->u32{(x^k).wrapping_mul(1664525).wrapping_add(1013904223)}',(x,k)=>U(BigInt.asUintN(32,(BigInt(x)^BigInt(k))*1664525n+1013904223n).toString())),
 task('clamp_signed',['x','lo','hi'],'Interpret all inputs as signed i32. If x<lo return lo, else if x>hi return hi, else return x. This order also applies when lo>hi.','(fn (x lo hi) (if (lt_s x lo) lo (if (gt_s x hi) hi x)))','fn run(x:u32,lo:u32,hi:u32)->u32{if (x as i32)<(lo as i32){lo}else if (x as i32)>(hi as i32){hi}else{x}}',(x,l,h)=>S(x)<S(l)?l:S(x)>S(h)?h:x),
 task('abs_sat',['x'],'Signed saturating absolute value: INT_MIN maps to INT_MAX. Return the bit pattern.','(fn (x) (if (eq x -2147483648) 2147483647 (if (lt_s x 0) (sub 0 x) x)))','fn run(x:u32)->u32{(x as i32).saturating_abs() as u32}',x=>Math.min(Math.abs(S(x)),2147483647)),
 task('sat_add_u',['a','b'],'Unsigned saturating addition, cap at 2^32-1.','(fn (a b) (let s (add a b) (if (lt_u s a) -1 s)))','fn run(a:u32,b:u32)->u32{a.saturating_add(b)}',(a,b)=>Math.min(a+b,4294967295)),
 task('low_mask',['n'],'Return a mask with the lowest min(n unsigned,32) bits set.','(fn (n) (if (ge_u n 32) -1 (sub (shl 1 n) 1)))','fn run(n:u32)->u32{if n>=32{u32::MAX}else{(1u32<<n)-1}}',n=>Number((1n<<BigInt(Math.min(n,32)))-1n)),
 task('rotate_mix',['x','n','k'],'Rotate x left by n modulo 32, XOR k, then add 17 modulo 2^32.','(fn (x n k) (add (xor (rotl x n) k) 17))','fn run(x:u32,n:u32,k:u32)->u32{(x.rotate_left(n)^k).wrapping_add(17)}',(x,n,k)=>{let r=BigInt(x),s=BigInt(n%32);return Number(BigInt.asUintN(32,((BigInt.asUintN(32,(r<<s)|(r>>(32n-s))))^BigInt(k))+17n));}),
 task('sum_squares',['n'],'Sum i*i for 0<=i<min(n unsigned,64), modulo 2^32.','(fn (n) (fold n 64 0 (a i) (add a (mul i i))))','fn run(n:u32)->u32{(0..n.min(64)).map(|i|i*i).sum()}',n=>{n=Math.min(n,64);return (n-1)*n*(2*n-1)/6||0;}),
 task('pow_wrap',['x','n'],'Compute x to the power min(n unsigned,32), modulo 2^32; exponent zero returns 1.','(fn (x n) (fold n 32 1 (a i) (mul a x)))','fn run(x:u32,n:u32)->u32{x.wrapping_pow(n.min(32))}',(x,n)=>Number(BigInt.asUintN(32,BigInt(x)**BigInt(Math.min(n,32))))),
 task('xor_pop',['a','b'],'Count the set bits in a XOR b.','(fn (a b) (popcnt (xor a b)))','fn run(a:u32,b:u32)->u32{(a^b).count_ones()}',(a,b)=>pop(U(a^b))),
 task('prefix_parity',['x','n'],'XOR the lowest min(n unsigned,32) individual bits of x; return 0 or 1.','(fn (x n) (fold n 32 0 (a i) (xor a (and (shr_u x i) 1))))','fn run(x:u32,n:u32)->u32{(0..n.min(32)).fold(0,|a,i|a^((x>>i)&1))}',(x,n)=>pop(Number(BigInt(x)&((1n<<BigInt(Math.min(n,32)))-1n)))%2),
 task('sat_sub_s',['a','b'],'Interpret a,b as signed i32, saturating subtraction, return result bit pattern.','(fn (a b) (let d (sub a b) (if (andb (lt_s b 0) (lt_s d a)) 2147483647 (if (andb (gt_s b 0) (gt_s d a)) -2147483648 d))))','fn run(a:u32,b:u32)->u32{(a as i32).saturating_sub(b as i32) as u32}',(a,b)=>U(sat(S(a)-S(b),-2147483648,2147483647))),
 task('lowbit',['x'],'Return only the least significant set bit of x, or zero when x is zero.','(fn (x) (and x (sub 0 x)))','fn run(x:u32)->u32{x & x.wrapping_neg()}',x=>{if(x===0)return 0;for(let i=0;i<32;i++)if((x>>>i)&1)return 2**i;}),
 task('reverse_bits',['x'],'Reverse the order of all 32 bits.','(fn (x) (fold 32 32 0 (a i) (or (shl a 1) (and (shr_u x i) 1))))','fn run(x:u32)->u32{x.reverse_bits()}',rev),
 task('count_below',['seed','n','limit'],'Count i in [0,min(n unsigned,64)) for which (seed XOR i) unsigned < limit.','(fn (seed n limit) (fold n 64 0 (a i) (if (lt_u (xor seed i) limit) (add a 1) a)))','fn run(seed:u32,n:u32,limit:u32)->u32{(0..n.min(64)).filter(|&i|(seed^i)<limit).count() as u32}',(seed,n,limit)=>Array.from({length:Math.min(n,64)},(_,i)=>U(seed^i)).filter(x=>x<limit).length),
 task('nested_sum',['n','m'],'For i in [0,min(n unsigned,8)) and j in [0,min(m unsigned,8)), sum i+j modulo 2^32.','(fn (n m) (fold n 8 0 (a i) (add a (fold m 8 0 (b j) (add b (add i j))))))','fn run(n:u32,m:u32)->u32{let (n,m)=(n.min(8),m.min(8));m*n*(n+m).saturating_sub(2)/2}',(n,m)=>{n=Math.min(n,8);m=Math.min(m,8);let r=0;for(let i=0;i<n;i++)for(let j=0;j<m;j++)r+=i+j;return r;}),
];
export function getTask(id){const t=tasks.find(t=>t.id===id);if(!t)throw Error('unknown task '+id);return t;}
const EDGES=[0,1,2,7,31,32,63,64,65,2147483647,2147483648,2147483649,4294967295];
function random(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return s>>>0;};}
export function vectors(t,seed=0x5eeda123,kind='holdout'){
  const args=[],arity=t.params.length,r=random(seed);if(kind==='public'){for(let i=0;i<8;i++)args.push(Array.from({length:arity},(_,j)=>EDGES[(i+3*j)%EDGES.length]));}
  else if(kind==='holdout'){const publicKeys=new Set(vectors(t,seed,'public').map(v=>v.args.join(',')));function cross(a){if(a.length===arity){if(!publicKeys.has(a.join(',')))args.push(a);return;}for(const x of EDGES)cross([...a,x]);}cross([]);for(let i=0;i<256;i++){const a=Array.from({length:arity},r);if(!publicKeys.has(a.join(',')))args.push(a);}}
  else throw Error('unknown vector kind');
  return args.map(a=>({args:a,expected:U(t.oracle(...a))}));
}

// Trial-only additional seed-dependent correlated boundary probes. Keep the
// static reference corpus unchanged so historical reference counts still mean
// the same thing. The trial judge never returns hidden inputs or diagnostics.
export function trialVectors(task, seed, kind) {
  const base = vectors(task, seed, kind);
  if (kind !== 'holdout') return base;
  if (!Number.isInteger(seed) || seed < 1 || seed > 4294967295) {
    throw Error('explicit secret holdout seed required');
  }
  const rng = random((seed ^ 0x8e71bc39) >>> 0);
  const seen = new Set([...vectors(task, seed, 'public'), ...base].map(v => v.args.join(',')));
  const out = [...base];
  for (let i = 0; i < 256; i++) {
    const anchor = EDGES[rng() % EDGES.length];
    const args = task.params.map(() => (anchor + (rng() % 129) - 64) >>> 0);
    const key = args.join(',');
    if (!seen.has(key)) {
      seen.add(key);
      out.push({args, expected: U(task.oracle(...args))});
    }
  }
  return out;
}
