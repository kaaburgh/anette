#![no_std]
mod kernels;
use kernels::*;
const CAP:usize=65536;
static mut INPUT:[i32;CAP]=[0;CAP];
#[panic_handler]
fn panic(_: &core::panic::PanicInfo)->!{core::arch::wasm32::unreachable()}
#[no_mangle]
pub extern "C" fn input_ptr()->*mut i32{core::ptr::addr_of_mut!(INPUT).cast::<i32>()}
#[no_mangle]
pub extern "C" fn run(n:u32,p:i32,kind:u32)->i32{
 if n as usize>CAP {core::arch::wasm32::unreachable()}
 // Benchmark fixture only: one private allocation, immutable during synchronous call.
 let a=unsafe{core::slice::from_raw_parts(input_ptr(),n as usize)};
 match kind{0=>sum(a,p),1=>count(a,p),2=>max(a,p),3=>hash(a,p),4=>energy(a,p),5=>weighted(a,p),_=>core::arch::wasm32::unreachable()}
}
