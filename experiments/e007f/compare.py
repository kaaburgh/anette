import json,sys,statistics
def load(p):
    rows=list(map(json.loads,open(p)))
    out={(r['task'],r['n']):r for r in rows}
    assert len(out)==len(rows)
    return out
tables=list(map(load,sys.argv[1:]));assert len(tables)>=2 and all(t.keys()==tables[0].keys() for t in tables)
names=[next(iter(t.values()))['engine'] for t in tables]
print('engines: '+', '.join(names))
for k in tables[0]:
    rows=[t[k] for t in tables]
    assert len({r['checksum'] for r in rows})==1,(k,[r['checksum'] for r in rows])
    assert len({r['reps'] for r in rows})==1
    med=[statistics.median(r['raw']) for r in rows]
    print(f'{k[0]:18} n={k[1]:5} '+ ' '.join(f'{name}={v:.4f}' for name,v in zip(names,med))+' ns/element')
