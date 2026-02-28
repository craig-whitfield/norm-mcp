import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registerCheckBaseline } from "../src/tools/check-baseline.js";
import { registerBatchCheck } from "../src/tools/batch-check.js";
import { registerListCategories } from "../src/tools/list-categories.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

async function createTestClientServer() {
  const server = new McpServer({ name: "norm-mcp", version: "1.0.0" });
  registerCheckBaseline(server);
  registerBatchCheck(server);
  registerListCategories(server);

  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return { server, client };
}

describe("Norm MCP Server", () => {
  let client: Client;
  let server: McpServer;

  beforeEach(async () => {
    mockFetch.mockReset();
    const result = await createTestClientServer();
    client = result.client;
    server = result.server;
  });

  afterEach(async () => {
    await client.close();
    await server.close();
  });

  describe("Tool listing", () => {
    it("lists all three tools", async () => {
      const result = await client.listTools();
      const names = result.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        "batch_check",
        "check_baseline",
        "list_categories",
      ]);
    });

    it("check_baseline has correct required fields", async () => {
      const result = await client.listTools();
      const tool = result.tools.find((t) => t.name === "check_baseline");
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.required).toEqual(["category", "value"]);
    });

    it("batch_check requires items array", async () => {
      const result = await client.listTools();
      const tool = result.tools.find((t) => t.name === "batch_check");
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.required).toEqual(["items"]);
    });

    it("list_categories has empty input schema", async () => {
      const result = await client.listTools();
      const tool = result.tools.find((t) => t.name === "list_categories");
      expect(tool).toBeDefined();
      expect(tool!.inputSchema.required).toBeUndefined();
    });

    it("all tools have descriptions", async () => {
      const result = await client.listTools();
      for (const tool of result.tools) {
        expect(tool.description).toBeTruthy();
      }
    });
  });

  describe("check_baseline tool", () => {
    it("sends correct POST request", async () => {
      const mockResponse = {
        data: {
          category: "salary:software_engineer",
          value: 150000,
          percentile: 75,
          deviation: 0.5,
          flagged: false,
          baseline: { mean: 130000, median: 125000, p10: 80000, p90: 180000 },
          summary: "Value is within normal range (75th percentile)",
        },
      };
      mockFetch.mockResolvedValueOnce(createMockResponse(mockResponse));

      const result = await client.callTool({
        name: "check_baseline",
        arguments: {
          category: "salary:software_engineer",
          value: 150000,
        },
      });

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toContain("/v1/check");
      expect(options.method).toBe("POST");
      const body = JSON.parse(options.body);
      expect(body.category).toBe("salary:software_engineer");
      expect(body.value).toBe(150000);

      expect(result.isError).toBeFalsy();
      const content = result.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0].text);
      expect(parsed.data.percentile).toBe(75);
    });

    it("includes optional fields", async () => {
      mockFetch.mockResolvedValueOnce(
        createMockResponse({ data: { percentile: 50 } })
      );

      await client.callTool({
        name: "check_baseline",
        arguments: {
          category: "salary:software_engineer",
          value: 120000,
          unit: "USD",
          region: "US",
          company_size: "startup",
        },
      });

      const body = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(body.unit).toBe("USD");
      expect(body.region).toBe("US");
      expect(body.company_size).toBe("startup");
    });

    it("returns isError on 429 rate limit", async () => {
      mockFetch.mockResolvedValueOnce(
        createMockResponse(
          { error: "rate_limited", message: "Free tier limit exceeded" },
          429
        )
      );

      const result = await client.callTool({
        name: "check_baseline",
        arguments: {
          category: "test",
          value: 100,
        },
      });

      expect(result.isError).toBe(true);
    });

    it("handles network failure gracefully", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await client.callTool({
        name: "check_baseline",
        arguments: {
          category: "test",
          value: 100,
        },
      });

      expect(result.isError).toBe(true);
      const content = result.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0].text);
      expect(parsed.error).toBe("request_failed");
      expect(parsed.message).toBe("Network error");
    });
  });

  describe("batch_check tool", () => {
    it("sends correct POST request with items array", async () => {
      const mockResponse = {
        data: {
          results: [
            { category: "salary:engineer", percentile: 75, flagged: false },
            { category: "expense:cloud", percentile: 95, flagged: true },
          ],
          summary: { total: 2, flagged: 1, normal: 1 },
        },
      };
      mockFetch.mockResolvedValueOnce(createMockResponse(mockResponse));

      const result = await client.callTool({
        name: "batch_check",
        arguments: {
          items: [
            { category: "salary:engineer", value: 150000 },
            { category: "expense:cloud", value: 50000, unit: "USD" },
          ],
        },
      });

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toContain("/v1/batch");
      expect(options.method).toBe("POST");
      const body = JSON.parse(options.body);
      expect(body.items).toHaveLength(2);
      expect(body.items[0].category).toBe("salary:engineer");

      expect(result.isError).toBeFalsy();
      const content = result.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0].text);
      expect(parsed.data.summary.flagged).toBe(1);
    });

    it("handles server error", async () => {
      mockFetch.mockResolvedValueOnce(
        createMockResponse({ error: "internal_error" }, 500)
      );

      const result = await client.callTool({
        name: "batch_check",
        arguments: {
          items: [{ category: "test", value: 100 }],
        },
      });

      expect(result.isError).toBe(true);
    });
  });

  describe("list_categories tool", () => {
    it("sends correct GET request", async () => {
      const mockResponse = {
        data: {
          categories: [
            {
              domain: "salary",
              categories: [
                "salary:software_engineer",
                "salary:data_scientist",
              ],
            },
            {
              domain: "expense",
              categories: ["expense:cloud_hosting", "expense:saas_tools"],
            },
          ],
          total: 4,
        },
      };
      mockFetch.mockResolvedValueOnce(createMockResponse(mockResponse));

      const result = await client.callTool({
        name: "list_categories",
        arguments: {},
      });

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toContain("/v1/categories");
      expect(options.method).toBeUndefined();

      expect(result.isError).toBeFalsy();
      const content = result.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0].text);
      expect(parsed.data.total).toBe(4);
    });

    it("handles network failure gracefully", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Connection refused"));

      const result = await client.callTool({
        name: "list_categories",
        arguments: {},
      });

      expect(result.isError).toBe(true);
      const content = result.content as Array<{ type: string; text: string }>;
      const parsed = JSON.parse(content[0].text);
      expect(parsed.error).toBe("request_failed");
    });
  });

  describe("Configuration", () => {
    it("uses default API URL", async () => {
      mockFetch.mockResolvedValueOnce(
        createMockResponse({ data: { percentile: 50 } })
      );

      await client.callTool({
        name: "check_baseline",
        arguments: { category: "test", value: 100 },
      });

      const url = mockFetch.mock.calls[0][0] as string;
      expect(url).toBe("https://norm.agentutil.net/v1/check");
    });
  });
});

describe("Configuration module", () => {
  it("exports default API URL", async () => {
    const config = await import("../src/config.js");
    expect(config.API_URL).toBe("https://norm.agentutil.net");
    expect(config.REQUEST_TIMEOUT_MS).toBe(10_000);
  });
});
