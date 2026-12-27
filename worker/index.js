/**
 * Runs for /assets/* only. The single-page fallback would answer a missing
 * code file with the app's HTML, which /_headers then caches for a year; a
 * plain, uncached 404 lets the next request succeed.
 */
export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (!response.headers.get("content-type")?.includes("text/html")) {
      return response;
    }
    return new Response("Not found", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  },
};
