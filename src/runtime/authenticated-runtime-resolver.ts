import type { McpContext } from "@prefecthq/fastmcp-ts/server";
import {
  WorkspaceRuntimeRegistry,
  type WorkspaceRuntime,
} from "./workspace-runtime.js";

export function createAuthenticatedRuntimeResolver(
  registry: WorkspaceRuntimeRegistry,
): (context: McpContext) => WorkspaceRuntime {
  return (context) => {
    const auth = context.auth;
    if (!auth) throw new Error("MouseClick authentication is required to resolve a workspace runtime.");

    if (!auth.scopes.includes("mcp")) throw new Error("Verified MCP token is missing the mcp scope.");

    if (!auth.scopes.includes("mcp")) {
      throw new Error("Verified MCP token is missing the mcp scope.");
    }

    const userId = auth.claims.userId;
    const workspaceId = auth.claims.workspaceId;
    if (typeof userId !== "string" || !userId.trim()) {
      throw new Error("Verified MCP token is missing the userId claim.");
    }
    if (typeof workspaceId !== "string" || !workspaceId.trim()) {
      throw new Error("Verified MCP token is missing the workspaceId claim.");
    }

    return registry.getOrCreate({ userId, workspaceId });
  };
}
