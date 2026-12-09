import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { loadOpportunities } from "./opportunities";
import { createServer } from "./server";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Accept, Content-Type, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Max-Age": "600",
  "Cache-Control": "no-store",
};

function allowedOrigin(origin: string | null) {
  if (origin === null) return true;
  try {
    const url = new URL(origin);
    // Public data and no credentials. Permit HTTPS origins and local HTTP tools.
    return url.origin === origin && (url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, _env: unknown, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname !== "/mcp") return new Response("Not found", { status: 404 });
    if (!allowedOrigin(request.headers.get("Origin"))) {
      return new Response("Forbidden origin", { status: 403 });
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    if (request.method !== "POST") {
      return Response.json({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32000, message: "Use POST for this stateless MCP endpoint." },
      }, { status: 405, headers: { ...cors, Allow: "POST, OPTIONS" } });
    }

    const server = createServer(() => loadOpportunities(url, ctx));
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);

    try {
      const response = await transport.handleRequest(request);
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries(cors)) headers.set(name, value);
      return new Response(response.body, { status: response.status, headers });
    } finally {
      await server.close();
    }
  },
};
