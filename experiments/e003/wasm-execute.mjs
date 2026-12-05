// Separate process inside the disposable sandbox. The parent enforces a deadline.
import fs from 'node:fs';

function reject(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function checkSignature(bytes, arity) {
  let p = 8;
  const types = [];
  const funcs = [];
  let exportIndex = -1;
  function u() {
    let v = 0;
    let shift = 0;
    for (let i = 0; i < 5; i++) {
      if (p >= bytes.length) reject('interface', 'truncated integer');
      const b = bytes[p++];
      v += (b & 127) * 2 ** shift;
      if (!(b & 128)) return v;
      shift += 7;
    }
    reject('interface', 'invalid integer');
  }
  function vec() {
    const n = u();
    if (n > bytes.length - p) reject('interface', 'truncated vector');
    const a = Array.from(bytes.subarray(p, p + n));
    p += n;
    return a;
  }
  while (p < bytes.length) {
    const id = bytes[p++];
    const len = u();
    const end = p + len;
    if (end > bytes.length) reject('interface', 'truncated section');
    if (![0, 1, 3, 7, 10].includes(id)) {
      reject('interface', 'forbidden Wasm section ' + id);
    }
    if (id === 1) {
      const n = u();
      for (let i = 0; i < n; i++) {
        if (bytes[p++] !== 0x60) reject('interface', 'unsupported type');
        types.push([vec(), vec()]);
      }
    } else if (id === 3) {
      const n = u();
      for (let i = 0; i < n; i++) funcs.push(u());
    } else if (id === 7) {
      const n = u();
      if (n !== 1) reject('interface', 'expected one export');
      const name = Buffer.from(vec()).toString('utf8');
      if (name !== 'run' || bytes[p++] !== 0) reject('interface', 'expected run function');
      exportIndex = u();
    }
    if (p > end) reject('interface', 'invalid section');
    p = end;
  }
  const t = types[funcs[exportIndex]];
  if (!t || t[0].length !== arity || t[0].some(x => x !== 0x7f) ||
      t[1].length !== 1 || t[1][0] !== 0x7f) {
    reject('interface', 'expected exact i32 signature');
  }
}

try {
  const {base64, arity, args} = JSON.parse(fs.readFileSync(0, 'utf8'));
  const bytes = Buffer.from(base64, 'base64');
  const mod = new WebAssembly.Module(bytes);
  checkSignature(bytes, arity);
  if (WebAssembly.Module.imports(mod).length ||
      JSON.stringify(WebAssembly.Module.exports(mod)) !== JSON.stringify([{name: 'run', kind: 'function'}])) {
    reject('interface', 'unexpected imports or exports');
  }
  const run = new WebAssembly.Instance(mod).exports.run;
  if (run.length !== arity) reject('interface', 'wrong arity');
  const values = args.map(a => {
    const x = run(...a);
    if (!Number.isInteger(x) || x < -2147483648 || x > 2147483647) {
      reject('interface', 'expected i32 result');
    }
    return x >>> 0;
  });
  console.log(JSON.stringify({status: 'executed', values}));
} catch (e) {
  console.log(JSON.stringify({
    status: 'rejected', code: e.code || 'invalid', message: String(e.message).slice(0, 2000),
  }));
}
