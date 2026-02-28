import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API_URL, REQUEST_TIMEOUT_MS } from "../config.js";

export function registerBatchCheck(server: McpServer): void {
  server.tool(
    "batch_check",
    "Check multiple values against their baselines in a single request. Returns individual results plus a summary of flagged/normal items. Max 100 items per batch.",
    {
      items: z
        .array(
          z.object({
            category: z.string().describe("Baseline category"),
            value: z.number().describe("Numeric value to check"),
            unit: z.string().optional().describe("Unit of measurement"),
            region: z.string().optional().describe("Geographic region"),
            company_size: z.string().optional().describe("Company size segment"),
          })
        )
        .min(1)
        .max(100)
        .describe("Array of items to check (1-100)"),
    },
    async ({ items }) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          REQUEST_TIMEOUT_MS
        );

        const response = await fetch(`${API_URL}/v1/batch`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ items }),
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
