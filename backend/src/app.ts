import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import dns from "node:dns";
import { applicationRouter } from "./routes.js";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

export function createApplication(initializer?: RequestHandler) {
  const app = express();
  app.use((request, response, next) => {
    const allowedOrigin = process.env.CLIENT_URL;
    const requestOrigin = request.get("origin");
    const originAllowed = Boolean(allowedOrigin && requestOrigin === allowedOrigin);

    if (originAllowed) {
      response.set("Access-Control-Allow-Origin", allowedOrigin);
      response.vary("Origin");
      response.set("Access-Control-Allow-Credentials", "true");
    }

    if (request.method === "OPTIONS") {
      if (originAllowed) {
        response.set("Access-Control-Allow-Methods", "GET,HEAD,PUT,PATCH,POST,DELETE");
        const requestedHeaders = request.get("Access-Control-Request-Headers");
        if (requestedHeaders) response.set("Access-Control-Allow-Headers", requestedHeaders);
      }
      response.sendStatus(204);
      return;
    }

    next();
  });
  app.use(express.json({ limit: "1mb" }));
  if (initializer) app.use(initializer);
  app.get("/health", (_request, response) => response.json({ status: "ok" }));
  app.use("/api", applicationRouter);
  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    console.error("Request failed", error);
    const status = typeof error === "object" && error !== null && "status" in error
      ? Number(error.status)
      : 500;
    const message = error instanceof Error ? error.message : "Internal server error";
    response.status(status).json({ error: status === 500 ? "Internal server error" : message });
  });
  return app;
}
