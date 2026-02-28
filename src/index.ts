#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerCheckBaseline } from "./tools/check-baseline.js";
import { registerBatchCheck } from "./tools/batch-check.js";
import { registerListCategories } from "./tools/list-categories.js";

const server = new McpServer({
  name: "norm-mcp",
  version: "1.0.0",
});

registerCheckBaseline(server);
registerBatchCheck(server);
registerListCategories(server);

const transport = new StdioServerTransport();
await server.connect(transport);
