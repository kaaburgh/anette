use std::{hint::black_box,time::Instant};
fn data(n:usize,seed:u32)->Vec<i32>{let mut x=seed; (0..n).map(|_|{x^=x<<13;x^=x>>17;x^=x<<5;x as i32}).collect()}
fn sum(a:&[i32],_:i32)->i32{a.iter().fold(0i32,|s,&x|s.wrapping_add(x))}
fn count(a:&[i32],p:i32)->i32{a.iter().filter(|&&x|x>p).count() as i32}
fn max(a:&[i32],_:i32)->i32{a.iter().copied().max().unwrap_or(i32::MIN)}
fn hash(a:&[i32],p:i32)->i32{a.iter().fold(0i32,|s,&x|(s^x).wrapping_mul(16777619).wrapping_add(p))}
fn energy(a:&[i32],p:i32)->i32{a.iter().filter(|&&x|(x as u32)<(p as u32)).fold(0i32,|s,&x|s.wrapping_add(x.wrapping_mul(x)))}
fn weighted(a:&[i32],p:i32)->i32{a.iter().enumerate().fold(0i32,|s,(i,&x)|s.wrapping_add(x.wrapping_mul((i as i32).wrapping_add(p))))}
fn main(){
 let tasks:[(&str,fn(&[i32],i32)->i32);6]=[("sum",sum),("count",count),("max",max),("hash",hash),("filtered_energy",energy),("weighted_sum",weighted)];
 for n in [256usize,4096,65536] {let a=data(n,123);let reps=(4194304/n).max(1);for (name,f) in tasks {
  let mut raw=Vec::new();let mut result=0i32;
  for b in 0..10 {let t=Instant::now();let mut checksum=0i32;for j in 0..reps {let p=(j as i32).wrapping_mul(1664525).wrapping_add(1013904223);checksum=checksum.wrapping_add(black_box(f)(black_box(&a),black_box(p)));}let elapsed=t.elapsed().as_nanos() as f64/(n*reps) as f64;if b>=3{raw.push(elapsed);result=checksum;}}
  println!("{{\"engine\":\"rust\",\"task\":\"{}\",\"n\":{},\"reps\":{},\"checksum\":{},\"raw\":{:?}}}",name,n,reps,result,raw);
 }}
}
