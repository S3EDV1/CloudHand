# Agent Guidelines

These project guidelines are adapted from the four principles in [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills). The upstream project is a behavioral reference, not a source of project architecture or implementation code.

## Think before coding
- State assumptions and identify uncertainty before making changes.
- Ask when a missing decision changes architecture, security, cost, or compatibility.
- Explain material tradeoffs and challenge unsafe or unnecessarily complex approaches.

## Simplicity first
- Implement the smallest change that meets the stated goal.
- Do not add speculative features, configuration, dependencies, or abstractions.
- Prefer existing project patterns and built-in platform capabilities.

## Surgical changes
- Keep diffs limited to the requested outcome.
- Do not reformat or refactor unrelated files.
- Preserve existing behavior unless the task explicitly changes it.

## Goal-driven execution
- Define observable acceptance criteria before implementation.
- Add or update a focused test that would fail for the reported defect.
- Run typecheck, tests, build, and relevant integration checks.
- Report exact commands and results. Never describe an unrun check as passing.

## MouseClick-specific constraints
- Never merge pull requests or deploy without explicit owner approval.
- Never request or expose user passwords, tokens, OTPs, or secrets.
- Treat process-local locks as concurrency controls, not tenant isolation.
- Treat URL parsing as insufficient SSRF protection; DNS resolution and network egress controls require separate verification.
- Treat desktop viewer authentication, X server access control, and Chromium sandboxing as security-critical.
- Do not claim multi-user readiness until authentication, authorization, resource isolation, and cross-user tests exist.


## Reference repositories and how to apply them

These repositories are learning references, not dependencies to copy wholesale:

- [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills): apply its four behavioral rules: think before coding, simplicity first, surgical changes, and goal-driven execution. This is a community adaptation of Karpathy's observations, not a skill authored or endorsed by Karpathy.
- [karpathy/autoresearch](https://github.com/karpathy/autoresearch): use a controlled experiment loop: establish a baseline, change one in-scope thing, run the same evaluation, record the result, and keep or revert. Its five-minute GPU-training budget is specific to that repository; MouseClick must choose budgets appropriate to its own tests and infrastructure.
- [karpathy/nanoGPT](https://github.com/karpathy/nanoGPT) and [karpathy/nanochat](https://github.com/karpathy/nanochat): favor a readable end-to-end path and small, understandable modules over speculative frameworks.
- [karpathy/micrograd](https://github.com/karpathy/micrograd) and [karpathy/minbpe](https://github.com/karpathy/minbpe): keep core behavior inspectable, provide small examples, and test the actual contract.
- [karpathy/llm.c](https://github.com/karpathy/llm.c): optimize only against a reproducible benchmark; do not trade away correctness or maintainability for an unmeasured speed claim.

The project's other reference repositories are also architectural/process references only:
- [fast-anything](https://github.com/EL4CTEO/fast-anything)
- [CLI-Anything](https://github.com/HKUDS/CLI-Anything)
- [rust-anything](https://github.com/erkamyaman/rust-anything)
- [Awesome-Rust-Cli-Tools](https://github.com/Rudra644/Awesome-Rust-Cli-Tools)
- [FastMCP](https://github.com/PrefectHQ/fastmcp)

Do not add any of these as runtime dependencies without explicit owner approval.

## MouseClick experiment loop

For each non-trivial change:

1. Record the baseline behavior and the focused test/benchmark.
2. State one hypothesis and keep the change within the smallest relevant surface.
3. Add a failing regression test before implementation when practical.
4. Run the focused test, then type checks/build and the relevant full suite.
5. Compare the result with baseline. Keep the change only if correctness improves or the intended metric improves without a material security, performance, or complexity regression.
6. Record unverified external integration separately; mocks and static checks do not count as live OAuth, Codespaces, viewer, or multi-tenant verification.

Do not run an unbounded autonomous experiment loop. Stop when the acceptance criteria are met, the test environment is unavailable, or further experiments need a user decision.
