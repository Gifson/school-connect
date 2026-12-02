
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

const initializationConfig = firebaseConfigured
  ? firebaseConfig
  : { apiKey: "not-configured", authDomain: "localhost", projectId: "not-configured", appId: "not-configured" };
const app = getApps().length ? getApp() : initializeApp(initializationConfig);

export const auth = getAuth(app);

export default app;
