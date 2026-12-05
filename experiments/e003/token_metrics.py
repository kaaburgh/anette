import json, pathlib, sys, tiktoken
root=pathlib.Path(sys.argv[1]); tasks=json.loads((root/'metrics.json').read_text()); formats=['air','json','wat','folded.wat','rs']; encodings={n:tiktoken.get_encoding(n) for n in ('o200k_base','cl100k_base')}
rows=[]
for t in tasks:
    row={'id':t['id'],'formats':{}}
    for f in formats:
        text=(root/(t['id']+'.'+f)).read_text(); row['formats'][f]={'bytes':len(text.encode()),**{n:len(e.encode_ordinary(text)) for n,e in encodings.items()}}
    rows.append(row)
totals={f:{m:sum(r['formats'][f][m] for r in rows) for m in ['bytes',*encodings]} for f in formats}
print(json.dumps(totals,indent=2)); (root/'token-metrics.json').write_text(json.dumps({'totals':totals,'rows':rows},indent=2))
