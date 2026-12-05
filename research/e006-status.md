# E006a progress (2026-12-05)

Stacked on E005 PR #5, whose 26 tests and benchmark passed. Added conservative durable publication reference using SQLite WAL + DiskCAS, complete certificate/test replay, generation-checked cross-process CAS, immutable pins, rollback, and real process crash tests. CI pending. No stateful semantics or automatic merge yet, no incremental persistence, no trusted remote evidence or authorization. See experiments/e006/README.md.

Next: CI and timings; E006b disjoint-change rebase/conflict handling with proof/test replay; assess incremental durable evidence before production backend. E003 real-model trials and H4 agent API trials remain open.
First E006 CI 47498886272 ran 34 tests, 33 passed. The program was correctly rejected for violating a postcondition, but one assertion incorrectly searched the error message for the structured code; corrected to test e.code. Added explicit three-way disjoint rebase, overlap conflicts and re-verification tests. Rerun pending.

E006b CI [47498981414](https://github.com/kaaburgh/anette/actions/runs/47498981414) passed all 36 tests, including rebase. Full-replay mode 15 measured edits, p50 ms (100 / 1000 components): pin 10.864 / 101.233, prepare 12.830 / 115.023, SQL commit 0.452 / 0.911, total 24.653 / 217.579. Main bottleneck full replay, not SQL. E006c adds warm incremental preparation + verified one-entry warm pin, full replay on cold/restart, explicit full baseline, differential tests. CI pending. No disk structural sharing, schema migration or external effects.
