import json, sys
for p in sys.argv[1:]:
    print(p)
    for line in open(p):
        d=json.loads(line); s=d["summary"]["readyMs"]
        print(f'{d["engine"]:10} n={d["n"]:4} g={d["g"]:3} initial={d["initialMs"]:9.3f}ms ready p50={s["p50"]:9.3f} p95={s["p95"]:9.3f} p99={s["p99"]:9.3f}',end="")
        if "rssLoaded" in d:
            print(f' rss_delta={(d["rssLoaded"]-d["rss0"])/2**20:.2f}MiB direct={d["directNs"]["p50"]:.1f}ns dispatch={d["guestHostGuestNs"]["p50"]:.1f}ns',end="")
        print()
