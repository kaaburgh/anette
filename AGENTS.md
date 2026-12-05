# Working on Anette

Read docs/requirements.md, docs/architecture.md, research/plan.md and research/status.md first. Follow the first unfinished research priority. Treat performance targets and proposed technologies as hypotheses. Do not claim a result without executed evidence; distinguish local tests from CI and from estimates. Preserve existing independent acceptance tests and make any policy/contract changes explicit. Keep experiments reproducible, report raw data/environment and failures, document decisions and update status in each PR. Prefer minimal vertical slices over building unused infrastructure. Do not merge your own experiment PR without explicit authorization. Do not add a license without the owner's decision.

## Process rules (added 2026-12-05)

- Each PR names the hypothesis and the gate in research/plan.md it serves, and the decision its result can change. Do not open a PR that serves no open gate.
- If the current gate is blocked (no model endpoint, missing credential, owner decision pending), prepare what the gate needs, then stop and report the blocker. Do not build adjacent infrastructure while waiting.
- Target main whenever the code is independent of open PRs. Keep stacks at most two PRs deep.
- Keep one status file: update research/status.md in each PR. Per-experiment detail belongs in experiments/<id>/README.md, not in new research/*-status.md files.
- Commit small raw results (JSONL samples and environment records, under about 1 MB per experiment) under experiments/<id>/results/. CI artifacts expire and are not durable evidence.
- Format code for human review: no minified one-line functions, especially in trusted checkers, validators, sandboxes and publication code (R7).
