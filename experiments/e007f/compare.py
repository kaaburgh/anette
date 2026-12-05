import json,sys,statistics
def load(p): return {(r['task'],r['n']):r for r in map(json.loads,open(p))}
w,r=map(load,sys.argv[1:]);assert w.keys()==r.keys()
for k in w:
    a,b=w[k],r[k];assert a['checksum']==b['checksum'],(k,a['checksum'],b['checksum'])
    assert a['reps']==b['reps']
    x,y=statistics.median(a['raw']),statistics.median(b['raw'])
    print(f'{k[0]:18} n={k[1]:5} wasm={x:8.3f} rust={y:8.3f} ns/element ratio={x/y:.2f}')
