import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { forwardErrorsToLog } from "./lib/diagnostics";
import { applyAppearance } from "./lib/theme";
import { isIOS, isTauriRuntime } from "./lib/tauri-api";
import "./index.css";

applyAppearance();
forwardErrorsToLog();
// Tauri penceresinde yerel başlık çubuğu yok: sağ üstteki pencere düğmelerine yer aç
if (isTauriRuntime()) document.documentElement.dataset.tauri = "1";
// iPhone / iPad: yatay taşmayı kilitle, çentik boşluklarını uygula (index.css)
if (isIOS()) document.documentElement.dataset.platform = "ios";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
