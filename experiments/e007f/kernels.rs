pub fn sum(a:&[i32],_:i32)->i32{a.iter().fold(0i32,|s,&x|s.wrapping_add(x))}
pub fn count(a:&[i32],p:i32)->i32{a.iter().filter(|&&x|x>p).count() as i32}
pub fn max(a:&[i32],_:i32)->i32{a.iter().copied().max().unwrap_or(i32::MIN)}
pub fn hash(a:&[i32],p:i32)->i32{a.iter().fold(0i32,|s,&x|(s^x).wrapping_mul(16777619).wrapping_add(p))}
pub fn energy(a:&[i32],p:i32)->i32{a.iter().filter(|&&x|(x as u32)<(p as u32)).fold(0i32,|s,&x|s.wrapping_add(x.wrapping_mul(x)))}
pub fn weighted(a:&[i32],p:i32)->i32{a.iter().enumerate().fold(0i32,|s,(i,&x)|s.wrapping_add(x.wrapping_mul((i as i32).wrapping_add(p))))}
