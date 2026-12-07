import { server } from "./server.js";

await server.run({ transport: "stdio" });
