# MCP server lifecycle and workspace isolation

## Current runtime

The MCP server exposes browser and virtual-desktop tools. The browser session, desktop operation lock, and virtual display are process-local resources. They are not currently partitioned by MCP client identity.

The supported isolation boundary for the current implementation is therefore **one MouseClick MCP process per Codespace/workspace**. Do not run multiple unrelated workspaces inside one MCP process and do not expose the stdio process through a shared network listener.

Multiple authorized clients may connect to the same workspace only when the workspace is intentionally shared with them. They will operate the same browser and desktop session.

## Code structure

- `src/server.ts` exports `createMouseClickServer()` and registers the existing tools.
- `src/index.ts` is the local stdio entry point and connects one server instance to `StdioServerTransport`.
- The factory creates a new MCP protocol server object. It does not create a new browser, desktop display, or operation lock; those remain workspace-process resources.

## Remote transport gate

## Public and multi-tenant remote transport gate

An experimental single-workspace Streamable HTTP preview now exists in the open PR stack. It is bound to one Codespace process, uses a manually configured fixed-expiry bearer token, and is exposed only through a private forwarded port. It is not a public/shared endpoint and does not provide control-plane-issued credentials, user/workspace membership checks, or multi-tenant isolation. Do not share its token or reuse one process across unrelated workspaces.

Do not promote this preview to a public or multi-user Streamable HTTP service until all of these are implemented and tested:

1. Authenticate every request with a revocable credential; never trust a caller-provided user or workspace ID.
2. Bind the credential to one MouseClick user, one GitHub account, one Codespace/workspace, and explicit scopes.
3. Verify workspace membership and credential revocation on every request, or use short-lived signed credentials with a tested revocation strategy.
4. Ensure the MCP process serving the request is the agent assigned to that exact workspace.
5. Enforce request origin/host protections, body limits, rate limits, and bounded session/resource use.
6. Prove with integration tests that credentials for workspace A cannot invoke tools in workspace B.

The official MCP SDK's HTTP handler is stateless by default and passes authentication information through; it does not authenticate tokens itself. Authentication must happen before dispatch. See the official [HTTP serving guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/http.md).

## What this change does not claim

This refactor does not add an HTTP endpoint, bearer-token issuance, Codespace agent provisioning, multi-tenant process isolation, or a live authenticated desktop viewer. It only separates MCP server construction from the stdio transport so a later transport can be added without duplicating tool registration.
