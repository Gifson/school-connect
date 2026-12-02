import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";
import { createApplication } from "../src/app.js";

async function withServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const server = createApplication().listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

describe("CORS middleware", () => {
  it("allows the configured origin and handles credentialed preflight requests", async () => {
    const previousOrigin = process.env.CLIENT_URL;
    process.env.CLIENT_URL = "https://school.example";
    try {
      await withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/health`, {
          headers: { Origin: "https://school.example" }
        });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("access-control-allow-origin"), "https://school.example");
        assert.equal(response.headers.get("access-control-allow-credentials"), "true");

        const preflight = await fetch(`${baseUrl}/api/auth/me`, {
          method: "OPTIONS",
          headers: {
            Origin: "https://school.example",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization,content-type"
          }
        });
        assert.equal(preflight.status, 204);
        assert.equal(preflight.headers.get("access-control-allow-methods"), "GET,HEAD,PUT,PATCH,POST,DELETE");
        assert.equal(preflight.headers.get("access-control-allow-headers"), "authorization,content-type");
      });
    } finally {
      if (previousOrigin === undefined) delete process.env.CLIENT_URL;
      else process.env.CLIENT_URL = previousOrigin;
    }
  });

  it("does not grant CORS access to a different origin", async () => {
    const previousOrigin = process.env.CLIENT_URL;
    process.env.CLIENT_URL = "https://school.example";
    try {
      await withServer(async (baseUrl) => {
        const response = await fetch(`${baseUrl}/health`, {
          headers: { Origin: "https://untrusted.example" }
        });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("access-control-allow-origin"), null);
      });
    } finally {
      if (previousOrigin === undefined) delete process.env.CLIENT_URL;
      else process.env.CLIENT_URL = previousOrigin;
    }
  });
});
