use std::{hint::black_box,time::Instant};
fn data(n:usize,mut x:u32)->Vec<i32>{(0..n).map(|_|{x^=x<<13;x^=x>>17;x^=x<<5;x as i32}).collect()}
#[inline(never)] fn map(a:&[i32],p:i32,out:&mut[i32])->usize{for (x,y) in a.iter().zip(out.iter_mut()){*y=x.wrapping_add(p);}a.len()}
#[inline(never)] fn filter(a:&[i32],p:i32,out:&mut[i32])->usize{let mut n=0;for &x in a{if x>p{out[n]=x;n+=1;}}n}
#[inline(never)] fn sum(a:&[i32])->i32{a.iter().fold(0i32,|s,&x|s.wrapping_add(x))}
#[inline(never)] fn odd_fused(a:&[i32],p:i32)->i32{a.iter().fold(0i32,|s,&x|s.wrapping_add(x.wrapping_add(p)))}
#[inline(never)] fn process_fused(a:&[i32],p:i32)->i32{a.iter().map(|x|x.wrapping_add(p)).filter(|&x|x>p).fold(0i32,|s,x|s.wrapping_add(x))}
#[inline(never)] fn custom_fused(a:&[i32],p:i32)->i32{let mut s=0i32;let mut i=0i32;for &x in a{if x&1!=0{s=s.wrapping_add(x.wrapping_add(p).wrapping_mul(3).wrapping_mul(i.wrapping_add(p)));i+=1;}}s}
#[inline(never)] fn custom_map(a:&[i32],p:i32,out:&mut[i32])->usize{let mut n=0;for &x in a{if x&1!=0{out[n]=x.wrapping_add(p).wrapping_mul(3);n+=1;}}n}
#[inline(never)] fn weighted(a:&[i32],p:i32)->i32{a.iter().enumerate().fold(0i32,|s,(i,&x)|s.wrapping_add(x.wrapping_mul((i as i32).wrapping_add(p))))}
fn run(task:&str,mode:&str,a:&[i32],p:i32,b:&mut[i32],c:&mut[i32])->i32{
 match (task,mode){
 ("sum",_)=>sum(a),
 ("odd","staged")=>{let n=map(a,p,b);sum(&b[..n])},
 ("odd","fused")=>odd_fused(a,p),
 ("process","staged")=>{let n=map(a,p,b);let m=filter(&b[..n],p,c);sum(&c[..m])},
 ("process","fused")=>process_fused(a,p),
 ("custom-flow","staged")=>{let n=custom_map(a,p,b);weighted(&b[..n],p)},
 ("custom-flow","fused")=>custom_fused(a,p),
 _=>panic!("invalid task")
 }
}
fn main(){
 let engine=std::env::args().nth(1).unwrap_or_else(||"native".to_string());
 for n in [256usize,4096,65536] {
  let a=data(n,123);let mut b=vec![0;n];let mut c=vec![0;n];let reps=(4194304/n).max(1);
  for task in ["sum","odd","process","custom-flow"] {for mode in ["staged","fused"]{
   let mut raw=Vec::new();let mut result=0;
   for batch in 0..10 {let t=Instant::now();let mut checksum=0i32;
    for j in 0..reps {let p=(j as i32).wrapping_mul(1664525).wrapping_add(1013904223);checksum=checksum.wrapping_add(black_box(run(black_box(task),black_box(mode),black_box(&a),black_box(p),black_box(&mut b),black_box(&mut c))));}
    let ns=t.elapsed().as_nanos() as f64/(n*reps) as f64;
    if batch>=3 {raw.push(ns);result=checksum;}
   }
   println!("{{\"engine\":\"{}-{}\",\"task\":\"{}\",\"n\":{},\"reps\":{},\"checksum\":{},\"raw\":{:?}}}",engine,mode,task,n,reps,result,raw);
  }}
 }
}
