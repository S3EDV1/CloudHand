import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createMouseClickServer } from "./server.js";

const server = createMouseClickServer();
const transport = new StdioServerTransport();
await server.connect(transport);
