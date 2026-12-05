use serde_json::{json, Value};
use std::{fs, path::PathBuf, sync::Arc, time::Instant};
use wasmtime::{Caller, Config, Engine, Func, Instance, Module, OptLevel, Store, Strategy, TypedFunc};

const X:i32=1234567;
const WARM:usize=20;
const SAMPLES:usize=100;
type Leaf=TypedFunc<i32,i32>;
type State=Option<Leaf>;
fn ms(t:Instant)->f64 { t.elapsed().as_secs_f64()*1000.0 }
fn expected(x:i32,k:i32)->i32 {(x^k).wrapping_mul(1664525).wrapping_add(1013904223)}
fn rss()->u64 {fs::read_to_string("/proc/self/status").unwrap_or_default().lines().find(|l|l.starts_with("VmRSS:")).and_then(|l|l.split_whitespace().nth(1)).and_then(|v|v.parse::<u64>().ok()).unwrap_or(0)*1024}
fn summary(mut a:Vec<f64>)->Value {a.sort_by(f64::total_cmp); let at=|q:f64|a[(a.len() as f64*q).ceil() as usize-1];json!({"p50":at(0.5),"p95":at(0.95),"p99":at(0.99)})}
fn group(store:&mut Store<State>,module:&Module,g:usize)->Arc<Vec<Leaf>> {
    let instance=Instance::new(&mut *store,module,&[]).unwrap();
    Arc::new((0..g).map(|j|instance.get_typed_func::<i32,i32>(&mut *store,&format!("f{j}")).unwrap()).collect())
}
fn throughput(store:&mut Store<State>,f:&Leaf)->(f64,i32) {
    let mut x=X;
    for _ in 0..10000 { x=f.call(&mut *store,x).unwrap(); }
    let t=Instant::now();
    for _ in 0..200000 {x=f.call(&mut *store,x).unwrap();}
    (ms(t)*1e6/200000.0,x)
}
fn main(){
    let a:Vec<_>=std::env::args().collect();
    assert_eq!(a.len(),5,"usage: e002-wasmtime winch|cranelift FIXTURES N G");
    let backend=&a[1];let root=PathBuf::from(&a[2]);let n:usize=a[3].parse().unwrap();let g:usize=a[4].parse().unwrap();
    assert!(g>0&&n>=g&&n%g==0);
    let mut config=Config::new();
    match backend.as_str() {
        "winch"=>{config.strategy(Strategy::Winch);},
        "cranelift"=>{config.strategy(Strategy::Cranelift);config.cranelift_opt_level(OptLevel::Speed);},
        _=>panic!("unknown backend"),
    }
    let dir=root.join(format!("{n}-{g}"));
    let initial:Vec<_>=(0..n/g).map(|j|fs::read(dir.join(format!("initial-{j}.wasm"))).unwrap()).collect();
    let edits:Vec<_>=(0..WARM+SAMPLES).map(|j|fs::read(dir.join(format!("edit-{j}.wasm"))).unwrap()).collect();
    let caller_bytes=fs::read(root.join("caller.wasm")).unwrap();
    let rss0=rss();let t=Instant::now();let engine=Engine::new(&config).unwrap();let engine_ms=ms(t);
    let mut store=Store::new(&engine,None::<Leaf>);
    let t=Instant::now();
    let mut active:Vec<_>=initial.iter().map(|bytes|group(&mut store,&Module::from_binary(&engine,bytes).unwrap(),g)).collect();
    let initial_ms=ms(t);
    for j in 0..n {assert_eq!(active[j/g][j%g].call(&mut store,X).unwrap(),expected(X,j as i32+1));}
    let rss_loaded=rss();
    *store.data_mut()=Some(active[0][0].clone());
    let dispatch=Func::wrap(&mut store,|mut caller:Caller<'_,State>,x:i32|->i32{
        let f=caller.data().as_ref().unwrap().clone();
        f.call(&mut caller,x).unwrap()
    });
    let caller_mod=Module::from_binary(&engine,&caller_bytes).unwrap();
    let caller_inst=Instance::new(&mut store,&caller_mod,&[dispatch.into()]).unwrap();
    let caller=caller_inst.get_typed_func::<i32,i32>(&mut store,"run").unwrap();
    let mut raw=Vec::new();
    for (i,bytes) in edits.iter().enumerate(){
        let t=Instant::now();
        Module::validate(&engine,bytes).unwrap();let v=ms(t);
        let module=Module::from_binary(&engine,bytes).unwrap();let c=ms(t);
        let inst=group(&mut store,&module,g);let ins=ms(t);
        let mut next=active.clone();next[0]=inst.clone();active=next;
        *store.data_mut()=Some(inst[0].clone());let act=ms(t);
        assert_eq!(caller.call(&mut store,X).unwrap(),expected(X,1000000+i as i32));
        for j in 1..g {assert_eq!(inst[j].call(&mut store,X).unwrap(),expected(X,j as i32+1));}
        let end=ms(t);
        if i>=WARM {raw.push(json!({"validateMs":v,"compileMs":c-v,"instantiateMs":ins-c,"activateMs":act-ins,"readyMs":act,"firstChecksMs":end-act,"includingChecksMs":end}));}
    }
    let mut direct=Vec::new();let mut indirect=Vec::new();
    for _ in 0..7{
        let (d,dx)=throughput(&mut store,&active[0][0]);let (h,hx)=throughput(&mut store,&caller);
        assert_eq!(dx,hx);direct.push(d);indirect.push(h);
    }
    let sums:serde_json::Map<String,Value>=raw[0].as_object().unwrap().keys().map(|k|(k.clone(),summary(raw.iter().map(|r|r[k].as_f64().unwrap()).collect()))).collect();
    println!("{}",json!({"engine":backend,"wasmtime":"36.0.23","n":n,"g":g,"modules":n/g,"warmup":WARM,"samples":SAMPLES,"engineMs":engine_ms,"initialMs":initial_ms,"rss0":rss0,"rssLoaded":rss_loaded,"rssEnd":rss(),"summary":sums,"directNs":summary(direct),"guestHostGuestNs":summary(indirect),"raw":raw}));
}
