import http from "node:http";
import net from "node:net";
import { BROWSER_PROXY_ORIGIN, isAllowedBrowserTarget } from "./next-local-network-guard.mjs";

function parseProxyTarget(value) {
  try {
    const target = new URL(value);
    if (!isAllowedBrowserTarget(target.href)) return null;
    return target;
  } catch { return null; }
}

function sendBlocked(response) {
  response.writeHead(403, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  response.end("Blocked: local test browser may access only the local Susanoo app and Supabase lab.\n");
}

export function createLocalBrowserProxy() {
  const server = http.createServer((request, response) => {
    if (request.url === "/__health" && ["127.0.0.1:3002", "localhost:3002"].includes(request.headers.host)) {
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end('{"status":"local-proxy-ready"}');
      return;
    }
    const target = parseProxyTarget(request.url);
    if (!target || target.protocol !== "http:") return sendBlocked(response);

    const headers = { ...request.headers, host: target.host, connection: "close" };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    const upstream = http.request({
      protocol: "http:",
      hostname: "127.0.0.1",
      port: Number(target.port),
      method: request.method,
      path: `${target.pathname}${target.search}`,
      headers,
    }, (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    });
    upstream.on("error", () => {
      if (!response.headersSent) response.writeHead(502, { "cache-control": "no-store" });
      response.end("Local destination unavailable.\n");
    });
    request.pipe(upstream);
  });

  server.on("connect", (_request, socket) => {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    socket.destroy();
  });

  server.on("upgrade", (request, socket, head) => {
    const target = parseProxyTarget(request.url);
    if (!target || target.protocol !== "ws:" || target.port !== "3001") {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
      return;
    }
    const upstream = net.connect({ host: "127.0.0.1", port: 3001 }, () => {
      const headers = { ...request.headers, host: target.host };
      delete headers["proxy-connection"];
      const lines = [`${request.method} ${target.pathname}${target.search} HTTP/${request.httpVersion}`];
      for (const [key, value] of Object.entries(headers)) {
        if (Array.isArray(value)) for (const part of value) lines.push(`${key}: ${part}`);
        else if (value !== undefined) lines.push(`${key}: ${value}`);
      }
      upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
  });

  return {
    server,
    async listen() {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(3002, "127.0.0.1", () => { server.off("error", reject); resolve(); });
      });
      const health = await fetch(`${BROWSER_PROXY_ORIGIN}/__health`);
      if (!health.ok) throw new Error("Local browser proxy health check failed");
    },
    async close() {
      if (!server.listening) return;
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
