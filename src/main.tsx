import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

const container = document.getElementById("root");
if (!container) throw new Error("Root container #root is missing from index.html");

// Remove the pre-hydration splash explicitly so there is never a double-paint.
const splash = document.getElementById("ss-splash");
if (splash) splash.remove();

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Offline support — progressive enhancement, production builds only.
// Relative URLs keep this working on root domains AND sub-path hosting (e.g. GitHub Pages).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {
      /* SW registration can fail on unsupported/insecure contexts — the game still runs */
    });
  });
}
