import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { API_URL, REQUEST_TIMEOUT_MS } from "../config.js";

export function registerCheckBaseline(server: McpServer): void {
  server.tool(
    "check_baseline",
    "Check if a value is within normal statistical baselines for a given category. Returns percentile, deviation, and whether the value is flagged as anomalous.",
    {
      category: z.string().describe("Baseline category (e.g. salary:software_engineer, expense:cloud_hosting)"),
      value: z.number().describe("Numeric value to check against the baseline"),
      unit: z
        .string()
        .optional()
        .describe("Unit of measurement (e.g. USD, hours, requests)"),
      region: z
        .string()
        .optional()
        .describe("Geographic region (e.g. US, EU, global)"),
      company_size: z
        .string()
        .optional()
        .describe("Company size segment (e.g. startup, mid-market, enterprise)"),
    },
    async ({ category, value, unit, region, company_size }) => {
      const body: Record<string, unknown> = { category, value };
      if (unit) body.unit = unit;
      if (region) body.region = region;
      if (company_size) body.company_size = company_size;

      try {
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          REQUEST_TIMEOUT_MS
        );

        const response = await fetch(`${API_URL}/v1/check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(body),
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
