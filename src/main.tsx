import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { clearLegacySupabaseResponseCache } from "./lib/legacyApiCache";
import { installChunkRecovery } from "./lib/chunkRecovery";

// Clean up authenticated response caches left behind by older service workers.
void clearLegacySupabaseResponseCache();
installChunkRecovery();

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
