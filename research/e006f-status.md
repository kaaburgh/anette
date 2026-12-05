# E006f progress

Integrated Merkle persistence, E005 evidence and E007 full release executable gate in opt-in v2 policy. Distinct from ungated benchmark; full release artifact still O(N). Tests and cumulative CI pending. Next: per-component executable CAS/translation receipts and incremental runtime materialization with bounded resource/call contracts; integrate memory-aware slice IR from PR #8, actual H2/H4 model trials. All PRs unmerged.
First cumulative test step passed in CI 47505050649. Added same-run gated/ungated Merkle storage benchmark: 100/1k/10k components, three warmups/eight measured edits, compare full cycle, logical bytes and cold replay. No claim until results checked.

Run 47505107329: 80/80 tests passed; benchmark failed due to relative import after copying harness to new directory. Fixed import; rerun required.

## E006f final evidence and continuation checkpoint
[CI 47505169492](https://github.com/kaaburgh/anette/actions/runs/47505169492), tested commit 3f1a71f75ac22841edf62c31ac72fbdd6b24dc83, job 145627691342: 80/80 cumulative tests passed, benchmark succeeded. AMD EPYC 9V74, Node 22.16, three warmups/eight measured edits. Same 100-node affected frontier. Warm p50 and new logical payload bytes:
| components | ungated ms | gated ms | ungated bytes | gated bytes |
|---:|---:|---:|---:|---:|
|100|11.485|12.183|1758|5252|
|1000|11.423|25.819|2294|37028|
|10000|12.278|166.324|3009|351835|
At 10k, full release gate dominates and restores O(N) work; p95 278.85ms (8 samples, max; one commit outlier). Cold replay 1612.72/1830.72 ms ungated/gated in this run. No physical I/O measurements, no direct comparison to other runners. No claim that ungated ~12ms includes executable generation. Initial benchmark import error corrected and rerun successfully.

## Next priorities
1. Incremental executable gate: persist independently validated per-component artifacts, versioned codegen/translation keys, preserve snapshot-consistent dispatch and bound resource/call costs; run affected executable tests before durable commit. Compare against conservative full-release gate and independently verify restart/rollback, invalid artifacts, crash and cross-process publication. Full release optimization can be separate.
2. Integrate memory-aware slice/control-flow and direct SIMD pilots (PR #8) into the same actual evidence/graph/execution path. Add typed memory/ownership and meaningful functional contracts beyond affine SSA; compare representative workloads.
3. Actual independent paired model trials H2 (driver ready in PR #3) and H4 (API/protocol ready in PR #10); no endpoint available here. Do not select language based on reference sizes or mock responses. 
4. Production-quality storage/rebase, revocation/audit and runtime lifetime/resource isolation as evidence requires; no premature native synthesis.

Current PRs: #3 real-trial driver CI succeeded; #8 memory/conditional/SIMD experiments 13 groups passed; #9 Merkle/receipt experiments 70 cumulative tests passed; #10 semantic API 74 cumulative passed; #11 this integration 80 cumulative passed. #8 is independent sibling on #7; #9→#10→#11 stacked. All unmerged for review; status files contain actual CI results and limitations. No general production implementation claim.
