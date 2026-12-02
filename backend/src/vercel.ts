import "dotenv/config";
import type { RequestHandler } from "express";
import { createApplication } from "./app.js";
import { connectDatabase } from "./config/database.js";
import { backfillRelationshipRecords } from "./services/relationshipMigration.service.js";

let initialization: Promise<void> | undefined;

function initializeBackend(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      const { CLIENT_URL, FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
      if (!CLIENT_URL) throw new Error("CLIENT_URL must be configured.");
      if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
        throw new Error("FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY must be configured.");
      }
      await connectDatabase();
      await backfillRelationshipRecords();
    })().catch((error: unknown) => {
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
}

const initializePerInstance: RequestHandler = (_request, _response, next) => {
  void initializeBackend().then(() => next()).catch(next);
};

const app = createApplication(initializePerInstance);

export default app;
