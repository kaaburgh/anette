# Status

Initial concept recorded 2026-12-05. Working name: Anette (Agent-Native Environment for Typed, Transactional Execution). Wasm-first, local-first, evidence-driven experiments; final backend and IR undecided. English documentation selected for potential collaboration. License not selected.

E001: mechanism spike implemented; 4/4 local tests passed, 1000 measured unique edits after 200 warmups. One unchanged caller compilation; p95 stage + activate 0.196536 ms. See [E001](../experiments/e001/README.md) for reproduction and limitations. No general verifier, concurrency, production security or baseline speedup claim. CI/review pending.

Next priority after E001 review: E002 real-backend and baseline benchmarks. Compare granularity, latency, throughput and memory; address snapshot reclamation and publication generation before concurrency work. Do not select a new IR before evidence from E002/E003. Earlier conversational research claims are not verified; independently review primary sources before citing them.
