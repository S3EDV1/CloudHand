import type { McpContext } from "@prefecthq/fastmcp-ts/server";
import {
  WorkspaceRuntimeRegistry,
  type WorkspaceRuntime,
} from "./workspace-runtime.js";

export type WorkspacePermission = "read" | "control";

export type WorkspaceAuthorizer = (
  context: McpContext,
  userId: string,
  workspaceId: string,
  permission: WorkspacePermission,
) => boolean | Promise<boolean>;

export function createAuthenticatedRuntimeResolver(
  registry: WorkspaceRuntimeRegistry,
): (context: McpContext, permission: WorkspacePermission) => Promise<WorkspaceRuntime> {
  return async (context, permission) => {
    const auth = context.auth;
    if (!auth) throw new Error("MouseClick authentication is required to resolve a workspace runtime.");
    if (!auth.scopes.includes("mcp")) throw new Error("Verified MCP token is missing the mcp scope.");
    if (permission !== "read" && permission !== "control") {
      throw new Error("A valid workspace permission is required.");
    }

    const userId = auth.claims.userId;
    const workspaceId = auth.claims.workspaceId;
    if (typeof userId !== "string" || !userId.trim() || userId !== userId.trim()) {
      throw new Error("Verified MCP token is missing or has an invalid userId claim.");
    }
    if (typeof workspaceId !== "string" || !workspaceId.trim() || workspaceId !== workspaceId.trim()) {
      throw new Error("Verified MCP token is missing or has an invalid workspaceId claim.");
    }

    // The signed user claim is the ownership boundary. Team membership and shared
    // workspaces are intentionally not part of the single-user product model.
    return registry.getOrCreate({ userId, workspaceId });
  };
}
