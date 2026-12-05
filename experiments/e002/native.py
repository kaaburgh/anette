import argparse, json, os, pathlib, platform, subprocess, tempfile, time
P=argparse.ArgumentParser(); P.add_argument('lang', choices=['go','rust']); P.add_argument('--samples',type=int,default=10); P.add_argument('--warmup',type=int,default=2); P.add_argument('--quick',action='store_true'); a=P.parse_args()
if a.samples<1 or a.warmup<0: P.error('invalid sample counts')
X=1234567; MASK=(1<<32)-1
def expected(x,k): return ((x^k)*1664525+1013904223)&MASK
def write_group(root,group,g,edit=None):
    constants=[group*g+i+1 for i in range(g)]
    if edit is not None: constants[0]=1000000+edit
    if a.lang=='go':
        code='package main\n'+''.join(f'func f{group*g+i}(x uint32) uint32 {{ return (x ^ {k})*1664525+1013904223 }}\n' for i,k in enumerate(constants)); p=root/f'g{group}.go'
    else:
        code=''.join(f'pub fn f{group*g+i}(x:u32)->u32 {{ (x ^ {k}).wrapping_mul(1664525).wrapping_add(1013904223) }}\n' for i,k in enumerate(constants)); p=root/'src'/f'g{group}.rs'
    p.write_text(code)
def run(cmd,root,env):
    t=time.perf_counter_ns(); r=subprocess.run(cmd,cwd=root,env=env,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True); return (time.perf_counter_ns()-t)/1e6,r.stdout.strip()
def summary(xs):
    s=sorted(xs); return {f'p{p}':s[(len(s)*p+99)//100-1] for p in (50,95,99)}
def measure(n,g):
    with tempfile.TemporaryDirectory(prefix='anette-native-') as tmp:
        root=pathlib.Path(tmp); env=os.environ.copy(); env.update({'GOPROXY':'off','GOSUMDB':'off','CARGO_NET_OFFLINE':'true','CARGO_INCREMENTAL':'1','GOWORK':'off'}); count=n//g
        if a.lang=='go':
            (root/'go.mod').write_text('module example.com/e002\ngo 1.21\n'); (root/'main.go').write_text('package main\nimport ("fmt";"os";"strconv")\nvar funcs = []func(uint32) uint32{'+','.join(f'f{i}' for i in range(n))+'}\nfunc main(){ i,e:=strconv.Atoi(os.Args[1]); if e!=nil {panic(e)}; x,e:=strconv.ParseUint(os.Args[2],10,32); if e!=nil {panic(e)}; fmt.Println(funcs[i](uint32(x))) }\n'); cmd=['go','build','-o','app','.']; exe=root/'app'; version=subprocess.check_output(['go','version'],text=True).strip()
        else:
            (root/'src').mkdir(); (root/'Cargo.toml').write_text('[package]\nname="e002native"\nversion="0.0.0"\nedition="2021"\n[profile.dev]\nincremental=true\nopt-level=0\n'); (root/'src'/'main.rs').write_text(''.join(f'mod g{j};\n' for j in range(count))+'static FUNCS: [fn(u32)->u32; '+str(n)+'] = ['+','.join(f'g{i//g}::f{i}' for i in range(n))+'];\nfn main(){ let mut a=std::env::args().skip(1); let i:usize=a.next().unwrap().parse().unwrap(); let x:u32=a.next().unwrap().parse().unwrap(); println!("{}", FUNCS[i](x)); }\n'); cmd=['cargo','build','--offline','--target-dir',str(root/'target')]; exe=root/'target'/'debug'/'e002native'; version=subprocess.check_output(['rustc','--version'],text=True).strip()
        for j in range(count): write_group(root,j,g)
        initial,_=run(cmd,root,env); _,v=run([str(exe),str(n-1),str(X)],root,env); assert int(v)==expected(X,n)
        noop,_=run(cmd,root,env); raw=[]
        for i in range(a.samples+a.warmup):
            t=time.perf_counter_ns(); write_group(root,0,g,i); write_ms=(time.perf_counter_ns()-t)/1e6; build_ms,_=run(cmd,root,env); check_ms,v=run([str(exe),'0',str(X)],root,env); assert int(v)==expected(X,1000000+i)
            if i>=a.warmup: raw.append(dict(writeMs=write_ms,buildMs=build_ms,readyMs=write_ms+build_ms,firstCheckMs=check_ms,includingCheckMs=write_ms+build_ms+check_ms))
        return dict(engine=a.lang,version=version,cpu=platform.processor(),platform=platform.platform(),n=n,g=g,warmup=a.warmup,samples=a.samples,initialMs=initial,noopMs=noop,summary={k:summary([r[k] for r in raw]) for k in raw[0]},raw=raw)
for n,g in ([(100,10),(1000,100)] if a.quick else [(10,1),(100,1),(100,10),(1000,1),(1000,10),(1000,100)]): print(json.dumps(measure(n,g)),flush=True)
