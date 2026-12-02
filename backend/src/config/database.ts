import mongoose from "mongoose";

export async function connectDatabase(): Promise<void> {
  const { MONGODB_URI, DB_NAME } = process.env;
  if (!MONGODB_URI || !DB_NAME) throw new Error("MONGODB_URI and DB_NAME must be configured.");
  await mongoose.connect(MONGODB_URI, { dbName: DB_NAME });
  console.info(`MongoDB connected (${DB_NAME}).`);
  mongoose.connection.on("error", (error) => console.error("MongoDB connection error", error));
  mongoose.connection.on("disconnected", () => console.warn("MongoDB disconnected."));
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
