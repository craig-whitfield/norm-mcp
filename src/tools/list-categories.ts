import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { API_URL, REQUEST_TIMEOUT_MS } from "../config.js";

export function registerListCategories(server: McpServer): void {
  server.tool(
    "list_categories",
    "List all available baseline categories grouped by domain. Free endpoint — no payment required.",
    {},
    async () => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          REQUEST_TIMEOUT_MS
        );

        const response = await fetch(`${API_URL}/v1/categories`, {
          headers: {
            Accept: "application/json",
          },
          signal: controller.signal,
        });

        clearTimeout(timeout);

        const data = await response.json();

        if (!response.ok) {
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(data, null, 2),
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(data, null, 2),
            },
          ],
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown error";
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify({ error: "request_failed", message }),
            },
          ],
          isError: true,
        };
      }
    }
  );
}
