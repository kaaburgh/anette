// Paired task-cluster bootstrap. Never turn incomplete or missing-usage
// trials into evidence for a gate. Reasoning tokens are already in output.
const formats = ['air', 'json', 'wat', 'rust'];
const valid = n => Number.isSafeInteger(n) && n >= 0;
const final = new Set(['accepted', 'public_failed', 'holdout_failed', 'provider_error', 'judge_error']);
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
function interval(xs) {
  if (!xs.length || xs.some(x => !Number.isFinite(x))) return null;
  const a = [...xs].sort((a,b) => a-b);
  return [a[Math.floor((a.length-1)*0.025)], a[Math.ceil((a.length-1)*0.975)]];
}
function aggregate(tasks) {
  const sums = Object.fromEntries(formats.map(f => [f,{n:0,ok:0,tokens:0}]));
  for (const task of tasks) for (const r of task) {
    const s = sums[r.format];
    s.n++; s.ok += Number(r.status === 'accepted');
    s.tokens += r.usage.input + r.usage.output;
  }
  return Object.fromEntries(formats.map(f => {
    const s = sums[f];
    return [f,{acceptance:s.ok/s.n, tpa:s.ok ? s.tokens/s.ok : null}];
  }));
}
function compare(a, candidate) {
  const baseline = ['rust','wat'].filter(f => a[f].tpa !== null)
    .sort((x,y) => a[x].tpa-a[y].tpa)[0];
  const c = a[candidate];
  if (!baseline) return {baseline:null,saving:null,acceptanceDelta:null};
  const b = a[baseline];
  return {baseline,saving:c.tpa !== null && b.tpa > 0 ? 1-c.tpa/b.tpa : null,
    acceptanceDelta:c.acceptance-b.acceptance};
}
export function pairedComparisons(rows, {seed=82623,samples=5000}={}) {
  if (!Number.isInteger(samples) || samples < 1) throw Error('invalid bootstrap samples');
  const models = new Map();
  for (const r of rows) {
    if (!models.has(r.model)) models.set(r.model,[]);
    models.get(r.model).push(r);
  }
  const out = [];
  for (const [model,rs] of models) {
    const tasks = new Map(), blocks = new Map();
    for (const r of rs) {
      if (!tasks.has(r.task)) tasks.set(r.task,[]);
      tasks.get(r.task).push(r);
      const k = JSON.stringify([r.task,r.rep]);
      if (!blocks.has(k)) blocks.set(k,[]);
      blocks.get(k).push(r);
    }
    const reason = [...blocks.values()].some(b => b.length!==4 || formats.some(f=>!b.some(r=>r.format===f)))
      ? 'unpaired' : rs.some(r=>!final.has(r.status))
      ? 'incomplete' : rs.some(r=>r.status==='provider_error'||r.status==='judge_error')
      ? 'infrastructure_failure' : rs.some(r=>!valid(r.usage?.input)||!valid(r.usage?.output))
      ? 'missing_usage' : tasks.size<2 ? 'insufficient_tasks' : null;
    if (reason) {out.push({model,eligible:false,reason});continue;}
    const clusters = [...tasks.values()];
    const a=aggregate(clusters), random=rng(seed);
    const draws={air:[],json:[]};
    for (let i=0;i<samples;i++) {
      const sample=clusters.map(()=>clusters[Math.floor(random()*clusters.length)]);
      const s=aggregate(sample);
      for (const c of ['air','json']) draws[c].push(compare(s,c));
    }
    for (const c of ['air','json']) {
      const point=compare(a,c), d=draws[c];
      out.push({model,candidate:c,eligible:true,tasks:clusters.length,samples,seed,...point,
        saving95:interval(d.map(x=>x.saving ?? NaN)),
        acceptanceDelta95:interval(d.map(x=>x.acceptanceDelta ?? NaN)),
        undefinedSavingDraws:d.filter(x=>x.saving===null).length});
    }
  }
  return out;
}
