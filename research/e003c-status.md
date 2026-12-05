# E003c — actual CPU model pilot, 2026-12-05

Completed [CI 47511167060](https://github.com/kaaburgh/anette/actions/runs/47511167060), job 145646519782, artifact 15928972259 (14-day retention). Qwen2.5-Coder-1.5B-Instruct Q4_K_M, verified GGUF SHA256 cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046; llama.cpp container digest sha256:6b0fd6310fcc703a1a28159848a4c34f4342b739c0bbe3d6ad681ed9b561faca. No external API or credentials. Balanced 3 tasks × 4 formats, seed 82623, holdout seed 123456, temperature 0, cap 256 generated tokens, one repair.

| Format | Completed | Public pass | Accepted | Total tokens (input + output, both attempts) |
|---|---:|---:|---:|---:|
| Rust | 3 | 0 | 0 | 3766 |
| JSON AST | 3 | 0 | 0 | 4113 |
| AIR | 3 | 0 | 0 | 4562 |
| WAT | 3 | 0 | 0 | 4228 |

All 24 requests completed; all 12 trials public_failed. Holdout never invoked. Tokens per accepted task undefined. Total 16669 tokens. Raw artifact manually inspected: 18/24 completions stopped normally, all wrapped in complete Markdown fences; 6/24 truncated at output limit (AIR mix and WAT mix/pow_wrap, both attempts). All 12 repair responses were byte-identical to their initial response. Strict judge rejected raw fences; this is a genuine interface confound, not evidence that any representation is worse. Inspection also finds substantive errors beyond fences (e.g. unsigned comparison in Rust signed clamp; incorrect Rust modulo expression; unsupported AIR grammar; malformed JSON AST). No normalized judge replay performed, so no numerical normalized acceptance claim.

Next preregistered direction: keep original strict results; replay all nontruncated responses with only a single complete outer Markdown fence removed, record raw and normalized verdicts separately. Then introduce a format-independent deterministic envelope adapter, grammar examples of comparable detail, larger equal token budget and nonzero repair sampling or explicit constrained decoding as separate experimental factors. Compare on a stronger model with enough successful tasks to avoid floor effect, and use multiple repetitions. Report all attempts and no holdout leakage. CPU pilot is feasibility evidence, not a basis for ranking representations or claims about frontier models. Automatic push trigger disabled after one completed run to avoid duplicating inference when updating documentation.
