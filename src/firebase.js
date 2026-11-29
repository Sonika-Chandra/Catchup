// firebase.js — sets up Firebase, App Check, and the AI models.
// Every other file imports the models from here.

import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";

// 1. Rebuild the config object from .env (Vite exposes only VITE_* variables).
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);

// 2. App Check. On localhost (`npm run dev`) use a DEBUG token instead of
//    Fraud Defense. The flag must be set BEFORE initializeAppCheck runs.
//    import.meta.env.DEV is true only in `npm run dev`, never in the built site.
if (import.meta.env.DEV) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}

initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true, // renews the token when the TTL (1 hour) runs out
});

// 3. The AI service, using the Gemini Developer API as the cloud backend.
const ai = getAI(app, { backend: new GoogleAIBackend() });

// Instructions the on-device model gets at the start of every session.
const onDeviceParams = {
  createOptions: {
    expectedInputs: [{ type: "text", languages: ["en"] }],
    expectedOutputs: [{ type: "text", languages: ["en"] }],
  },
};

// 4. Three models = three different "where may this run?" rules.

// Strict privacy (default): raw chat messages NEVER leave the laptop.
// If Gemini Nano isn't ready, this throws instead of silently using the cloud.
export const strictLocalModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams,
});

// Hybrid fallback (user opts in): on-device when possible, cloud otherwise.
// analyze.js masks names and numbers before anything can reach the cloud.
export const hybridModel = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
  onDeviceParams,
});

// Reply drafting: always cloud, and it only ever receives masked summaries.
export const cloudModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
});

// 5. Chrome only lets the on-device model load after a real user click,
//    so main.js calls this from inside a button handler.
export async function prepareDeviceModel(model, onProgress) {
  const maybePromise = model.initializeDeviceModel((val) =>
    onProgress(Math.round(val * 100))
  );
  // Some SDK versions return a promise here and some don't; handle both.
  if (maybePromise && typeof maybePromise.then === "function") await maybePromise;
}
