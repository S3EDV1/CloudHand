import { WorkspaceRuntime } from "./runtime/workspace-runtime.js";
import { createMouseClickServer } from "./server.js";

const runtime = new WorkspaceRuntime({ userId: "local", workspaceId: "default" });
const server = createMouseClickServer({ runtime });

try {
  await server.run({ transport: "stdio" });
} finally {
  await server.close();
  await runtime.close();
}
