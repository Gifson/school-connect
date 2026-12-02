import "dotenv/config";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { createApplication } from "./app.js";
import { backfillRelationshipRecords } from "./services/relationshipMigration.service.js";

const port = Number(process.env.PORT ?? 4000);
const app = createApplication();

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
