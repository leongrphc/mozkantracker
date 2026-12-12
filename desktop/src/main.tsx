import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyAppearance } from "./lib/theme";
import { isTauriRuntime } from "./lib/tauri-api";
import "./index.css";

applyAppearance();
// Tauri penceresinde yerel başlık çubuğu yok: sağ üstteki pencere düğmelerine yer aç
if (isTauriRuntime()) document.documentElement.dataset.tauri = "1";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
