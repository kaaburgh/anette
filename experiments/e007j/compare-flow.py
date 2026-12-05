import json,sys,statistics
rows=[r for p in sys.argv[1:] for r in map(json.loads,open(p))]
groups={}
for r in rows:
    k=(r['task'],r['n'])
    if r['engine'] in groups.setdefault(k,{}): raise ValueError('duplicate engine')
    groups[k][r['engine']]=r
for k,g in groups.items():
    assert len(g)==6,(k,list(g))
    assert len({r['checksum'] for r in g.values()})==1,(k,{x:r['checksum'] for x,r in g.items()})
    assert len({r['reps'] for r in g.values()})==1
    print(f'{k[0]:12} n={k[1]:5} '+' '.join(f'{name}={statistics.median(r["raw"]):.4f}' for name,r in g.items())+' ns/element')
