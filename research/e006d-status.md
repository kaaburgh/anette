# E006d progress

New structurally shared SQLite metadata CAS and immutable Merkle manifest, real E005 evidence checking, generation CAS, rollback, cold full replay and audit. Compared to E006c full manifest with differential tests, sparse write count, no-op dedup, corruption, real process crash and competing processes. Benchmark 100/1k/10k components with same 100-node affected frontier. CI pending. No final backend choice, executable gate integration, durable evidence receipts or schema migration; warm pin trusts unchanged immutable objects and only checks root, full audit/restart verifies descendants. See experiments/e006d/README.md.

## E006d CI evidence
[47503836968](https://github.com/kaaburgh/anette/actions/runs/47503836968), tested commit 69bca388589072873552f9bd91b4a2f8f8e327f0, job 145623571428: 8/8 tests passed. AMD EPYC 7763, Node 22.16.0, 3 warmups/15 samples (10k: 8). One edited leaf; 100 actual behavior tests affected. Same-run full-manifest warm vs structurally shared metadata, p50 elapsed and new logical payload bytes:
| components | full ms | Merkle ms | full bytes | Merkle bytes | Merkle objects | cold full ms | cold Merkle ms |
|---:|---:|---:|---:|---:|---:|---:|---:|
|100|17.530|12.722|40139|1758|8|16.387|22.320|
|1000|41.472|13.546|400659|2294|11|162.309|259.242|
|10000|298.750|14.468|4006237|3009|15|1570.860|2087.205|

At 10k: ~20.65x warm latency improvement and ~1331x reduction in new logical payload bytes; new physical SQL/WAL/index writes not measured. Merkle cold replay ~33% slower than full manifest. The distinct metadata storage engines are part of comparison. Warm pin verifies root only; every accessed object checked, full audit/cold replay checks all. No claim of immediate detection of latent corruption in untouched children, production scalability or real agent task cost. Next: examine durable authenticated evidence receipts with explicit policy version/epoch and fail-closed fallback; benchmark cold replay honestly. No automatic trust in model-provided verdicts.

## E006e — authenticated persistent evidence receipts
Opt-in trusted local HMAC authority (32-byte externally managed key, explicit epoch, manual checker/interpreter version). Proof receipt binds actual E004 verify key plus exact certificate digest; test receipt binds actual test key; kind/version/epoch/scope authenticated. ProofProject accepts receipts only through actual computed keys and configured authority; test restore requires full conditional proof closure. Real checks issue receipts only on success. Edited witnesses always rechecked. SQLite stores receipts atomically with publication, or refreshes optional cache after successful cold replay. Missing/invalid receipts fall back to actual checks; changed epoch/key invalidates cache. Full audit and rollback always replay; no key persisted in DB/repo. Key holders/trusted local code are TCB; not remote attestation or protection against malicious host. Reconstructs all graph/object data on cold start; compare cold replay to HMAC lookup on same DB, no predicted speedup. CI pending.

### E006e CI evidence
[47504157811](https://github.com/kaaburgh/anette/actions/runs/47504157811), tested commit c60f15b85fbdaf871d5ab3e895ab6023c4019758, job 145624564010: 70/70 cumulative tests passed, including authenticated receipt restore, witness/key/epoch/kind mismatch, test closure, invalid/missing cache repair and full audit. Intel Xeon 6975P-C, Node 22.16.0. Same DB, rotated order, full object/graph reconstruction in both modes. Cold pin median ms:
| components | full proof/test replay | authenticated receipts |
|---:|---:|---:|
|100|14.496|13.823|
|1000|135.665|129.998|
|10000|1273.764|1297.324|
Five samples at 100/1k, three at 10k. Receipt mode had exactly 2N successful lookups, zero actual proof/test checks; full mode N each. No meaningful cold speedup on this cheap affine workload; at 10k receipts slightly slower. Keep full replay default, receipts optional for expensive evidence, no general optimization claim. Receipt tables consume additional storage and require operator key/version/epoch lifecycle. No executable gate on this storage pilot yet. Do not compare absolute timings to prior AMD runner. Next priority E003b actual model trial driver and H4 context API evaluation; then integrate new semantic IR and executable artifacts with shared storage.
