# Reference review for MouseClick

Reviewed on 2026-12-07. These repositories are design and verification references, not a mandate to add their dependencies or rewrite MouseClick in another language.

## PrefectHQ/fastmcp and fastmcp-ts

Source:
- https://github.com/PrefectHQ/fastmcp
- https://github.com/PrefectHQ/fastmcp-ts

Applied:
- Use the maintained TypeScript counterpart, `@prefecthq/fastmcp-ts`, because MouseClick is already TypeScript/Node and owns Playwright, desktop, and Worker integrations.
- Keep MCP protocol lifecycle and tool registration inside FastMCP rather than hand-rolling a second MCP server.
- Keep stdio as the default transport. HTTP is a separate, authenticated preview path.
- Use Zod schemas and explicit tool descriptions; add tool-contract tests.

Not copied:
- No Python FastMCP runtime, no FastMCP Gateway, and no paid hosted service. FastMCP Gateway is a separate enterprise product and is outside the free-tier requirement.

## HKUDS/CLI-Anything

Source: https://github.com/HKUDS/CLI-Anything

Reviewed the 3MF harness CLI and its core tests.

Applied:
- Keep capabilities explicit and discoverable with stable names and typed inputs.
- Keep tool execution separate from presentation; return structured data rather than scraping terminal text.
- Validate arguments at the boundary and return deterministic, actionable errors.
- Prefer synthetic fixtures for unit tests, then real application/browser integration tests for end-to-end behavior.

Not copied:
- MouseClick is MCP-first, so a second general-purpose CLI would duplicate the main interface without a user need. A CLI may be added only for a concrete local administration or diagnostics use case.

## EL4CTEO/fast-anything

Source: https://github.com/EL4CTEO/fast-anything

Reviewed the Node recorder and profiling workflow.

Applied:
- Measure before optimizing. Separate CPU self-time from time spent waiting on Playwright, browser, desktop, network, and GitHub APIs.
- Keep any future trace/evidence capture bounded by event count, byte budget, and per-event size; capture failures without changing the operation's result.

Not copied:
- No Rust hot-path rewrite now. MouseClick's main costs are browser and desktop I/O, not demonstrated CPU bottlenecks. A Rust port would add build/runtime complexity without evidence of a speedup.

## erkamyaman/rust-anything

Source: https://github.com/erkamyaman/rust-anything

Reviewed the recorded-case replay tests and Node-oracle comparison tests.

Applied:
- Treat behavior compatibility as a testable contract: keep representative input/output/error fixtures and replay them after refactors.
- Verify error behavior and edge cases, not only successful results.
- Use isolated temporary directories and deterministic cleanup for tests that need filesystem state.

Not copied:
- No Rust migration. The useful contribution is the record/replay verification method, not the language choice.

## Rudra644/Awesome-Rust-Cli-Tools

Source: https://github.com/Rudra644/Awesome-Rust-Cli-Tools

Reviewed as a catalog of existing Rust-native utilities, not as an architecture or implementation framework.

Applied:
- Consult the catalog only when a measured, specific need exists for a standalone system utility; evaluate maintenance, license, platform support, and resource cost before adopting anything.

Not copied:
- No blanket Rust CLI dependencies, no large utility bundle, and no additional runtime binaries in the desktop container.

## Decision

Keep MouseClick TypeScript/Node + FastMCP + Playwright as the primary stack. Apply structured tool contracts, deterministic output, bounded evidence, and replay-style tests. Add a different language or utility only after a measured need and explicit owner approval.
