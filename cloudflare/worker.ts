interface Env {
  DB: { prepare(sql: string): { first<T>(): Promise<T | null> } };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const headers = { "Cache-Control": "no-store" };
    if (request.method !== "GET" || url.pathname !== "/api/health") {
      return Response.json({ error: "Not found" }, { status: 404, headers });
    }
    try {
      const result = await env.DB.prepare("SELECT 1 AS ok").first<{ok: number}>();
      if (result?.ok !== 1) throw new Error("Database unavailable");
      return Response.json({ status: "ok", database: "connected", stage: "connectivity-test" }, { headers });
    } catch {
      return Response.json({ status: "unavailable" }, { status: 503, headers });
    }
  }
};
