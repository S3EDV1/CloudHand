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
