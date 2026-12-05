# H4a — Local semantic agent API and stable context packages

Stacked on E006d/e (#9). Uses actual durable MerkleProject and E005 proof/test gates; no simulated verdicts. Local in-process API and JSON-lines stdin/stdout adapter: head, prefix search with pagination, inspect, context, run, propose, discard, publish. Implementation/certificate proposals are checked but never published automatically. Default agent protocol forbids publish; trusted embedding host may explicitly call publishApproved, or a trusted operator may start CLI with --allow-publish. This is a local trusted-control-plane distinction, not authentication or an OS security boundary; do not expose it directly to untrusted remote agents. Proposal handles are process-local, bounded, and lost on restart. Generation CAS and structured diagnostics. No semantic embedding search, remote service, concurrency/auth policy, model-generated tool calls or production MCP adapter.

Context payload contains target interface/contract/implementation/tests and direct dependency interfaces/contracts, not dependency implementations. For this exact affine pure-call pilot the declared contracts are sufficient for local reasoning. Canonical serialization/content digest excludes generation/snapshot envelope; equivalent callee implementation changes and unrelated edits preserve payload identity. Target implementation changes invalidate it. More general contracts/effects/state will need richer context selection; no claim that this is sufficient for arbitrary tasks.

Reproduce:
    node --test experiments/e004h4/*.test.mjs
    node experiments/e004h4/bench.mjs > context.jsonl
    node experiments/e004h4/setup-demo.mjs --root /tmp/anette-demo --components 100
    node experiments/e004h4/serve.mjs --root /tmp/anette-demo

Example requests (one per line):
    {"id":1,"method":"head","params":{}}
    {"id":2,"method":"context","params":{"symbol":"f000001"}}
    {"id":3,"method":"search","params":{"prefix":"f0000","limit":5}}

Benchmark: 100/1k/10k components, one target with intentionally longer but verified equivalent callee (69 ops), plus short callee at larger sizes. Compare canonical context payload bytes with ideal selected full node records (target + direct dependencies), and whole-project node bytes as a worst-case context reference. These are static serialization sizes, not real filesystem reads, LLM tokens, task quality or cost. Context timing includes local API and warm root pin, excludes inference. 100 measured context calls after ten warmups. CI pending.

H4b actual trial design: same held-out change tasks, same language/representation, model/version/effort, public requirements and acceptance tests; compare file tools (read/search/edit/test) against structured API (context/inspect/propose with structured diagnostics). Equal tool/inference budgets and repair policy, independent sessions, randomized balanced blocks, record complete provider usage including failed trials, context bytes/tokens, tool wall time, accepted fraction and total cost per accepted change. Use E003b driver conventions and a disposable judge host. No real model endpoint currently available; H4 remains unresolved. Do not equate static context reduction with token savings.
