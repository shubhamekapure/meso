import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { openDb } from "./db.js";
import { loadSeeds } from "./sitecards.js";
import { createServer } from "./server.js";

const db = openDb();
loadSeeds(db);
await createServer(db).connect(new StdioServerTransport());
