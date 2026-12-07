export interface McpAccess {
  canRead: boolean;
  canWrite: boolean;
}

export function getMcpAccess(scopes: readonly string[]): McpAccess {
  const granted = new Set(scopes);
  return {
    canRead: granted.has("mcp:read"),
    canWrite: granted.has("mcp:write"),
  };
}
