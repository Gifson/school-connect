import "dotenv/config";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { applicationRouter } from "./routes.js";
import dns from "node:dns";
import { backfillRelationshipRecords } from "./services/relationshipMigration.service.js";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(cors({ origin: process.env.CLIENT_URL ?? false, credentials: true }));
app.use(express.json({ limit: "1mb" }));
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

async function start(): Promise<void> {
  const { CLIENT_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
  if (!CLIENT_URL) throw new Error("CLIENT_URL must be configured.");
  if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
    throw new Error("FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY must be configured.");
  }
  await connectDatabase();
  await backfillRelationshipRecords();
  const server = app.listen(port, () => console.info(`API listening on port ${port}.`));

  const shutdown = async (signal: string) => {
    console.info(`${signal} received; closing server.`);
    server.close(async (error) => {
      if (error) {
        console.error("HTTP server shutdown failed", error);
        process.exitCode = 1;
      }
      await disconnectDatabase();
      process.exit();
    });
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void start().catch((error: unknown) => {
  console.error("API startup failed", error);
  process.exitCode = 1;
});
