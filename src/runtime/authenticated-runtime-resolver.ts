import type { McpContext } from "@prefecthq/fastmcp-ts/server";
import {
  WorkspaceRuntimeRegistry,
  type WorkspaceRuntime,
} from "./workspace-runtime.js";

export type WorkspaceAuthorizer = (
  context: McpContext,
  userId: string,
  workspaceId: string,
) => boolean | Promise<boolean>;

export function createAuthenticatedRuntimeResolver(
  registry: WorkspaceRuntimeRegistry,
  authorizeWorkspace: WorkspaceAuthorizer,
): (context: McpContext) => Promise<WorkspaceRuntime> {
  return async (context) => {
    const auth = context.auth;
    if (!auth) throw new Error("MouseClick authentication is required to resolve a workspace runtime.");
    if (!auth.scopes.includes("mcp")) throw new Error("Verified MCP token is missing the mcp scope.");

    const userId = auth.claims.userId;
    const workspaceId = auth.claims.workspaceId;
    if (typeof userId !== "string" || !userId.trim()) {
      throw new Error("Verified MCP token is missing the userId claim.");
    }
    if (typeof workspaceId !== "string" || !workspaceId.trim()) {
      throw new Error("Verified MCP token is missing the workspaceId claim.");
    }

    if (!await authorizeWorkspace(context, userId, workspaceId)) {
      throw new Error("User is not authorized for this workspace.");
    }

    return registry.getOrCreate({ workspaceId });
  };
}
