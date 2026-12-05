# E004b — Reverse-dependency invalidation and durable local CAS

## Scope and design

Fixed acyclic topology (node set and edges immutable in this prototype); edits may change implementation, contract, interface or own tests, not topology or toolchain environment. Rebuild on topology/environment change. The earlier graph implementation remains an independent full-recompute oracle. New key domains deliberately differ; compare affected artifact sets and fresh-rebuild identity, not digest equality with v1.

Records carry an ABI, contract and implementation digest; a Merkle transitive footprint includes own semantics and ordered dependency identities, edge kinds and dependency footprints. Local codegen and proof keys depend on immediate ABI/contract or explicit implementation-sensitive footprints. Tests depend on the transitive footprint plus own tests and execution environment. A proof cache hit is conditional evidence; never a publication permission. A test-only edit does not propagate because no other node's tests depend on its test source in this model.

A persistent balanced binary tree stores records in stable symbol order. Immutable snapshot handles own Merkle roots through a WeakMap; unchanged paths share records. A reverse-edge worklist uses a topological rank heap, so multiple edits are processed dependency-first exactly once. Only changed transitive footprints enqueue callers. Identical semantic updates keep the same content ID. Old handles remain readable; no global Map copy. Runtime cost O(sum of visited dependency/reverse edges * log N + changed records * log N + heap operations), plus hashing actual record payloads. Graph construction and full export still touch the full graph. Worst-case leaf edit on a chain visits every ancestor; not all changes are cheap. No cycle support; large payload/input budgets not enforced. Content identity is not a publication generation.

DiskCAS stores bytes by SHA-256, verifies reads and existing bytes, publishes via same-directory temp + fsync + atomic no-clobber hard link + directory fsync. Directory must already exist, on a trusted local POSIX filesystem supporting these operations. No garbage collection, interrupted-writer temp cleanup, hostile-filesystem defense, remote authentication or full transactional snapshot persistence. Concurrent identical writers deduplicate. A disk CAS object is not proof of origin, authority, or successful verification.

## Tests and measurement

    node --test experiments/e004/*.test.mjs
    node experiments/e004/bench.mjs > e004-results.jsonl

Randomized DAG tests compare impact sets with the old oracle and all records/content IDs with new full rebuild, including multiple edits, branch isolation, undo, no-ops, policy assumptions and invalid graph/patch cases. Benchmark compares incremental vs fresh Merkle construction using identical edits and checks identity on every run. Sizes 1k/10k/50k with disconnected 100-node trees and 3k worst-case chain; 2 warmups, 15 samples (50k: 8). Input preparation excluded from full construction, no disk or verification/inference in the timed region. No claim of production graph performance. CI stores raw samples. Actual results pending.

## Next gate

Verify CI and quantify sparse-frontier advantage and dense worst case. Integrate actual evidence, trusted publication gates and proof checker in E005, without assuming E003 final IR. E004c may add structural edits, durable manifests and a real semantic API later. Do not equate this prototype with production incremental compilation, or claim H4 agent cost savings.
