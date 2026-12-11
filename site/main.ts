import { render } from "solid-js/web";
import { OasisSiteApp } from "./OasisSiteApp.js";
import "../src/styles/oasis-editor.css";
import "./styles/base.css";
import "./styles/app.css";
import { installEditorDebugControl } from "../src/utils/logger.js";
import { createOasisEditor } from "../src/app/bootstrap/createOasisEditorApp.js";

// Engine 3.1 (§10): debug builds expose the public factory so browser
// tests can mount additional full editor instances on the same page
// (multiple-editor isolation). Production bundles are unaffected.
const viteEnv =
  (import.meta as { env?: Record<string, string | boolean | undefined> })
    .env ?? {};
if (viteEnv.VITE_OASIS_CANVAS_DEBUG === "1" || viteEnv.DEV === true) {
  (
    window as unknown as {
      __oasisCreateEditor?: typeof createOasisEditor;
    }
  ).__oasisCreateEditor = createOasisEditor;
}

const container = document.getElementById("oasis-editor-root");
if (!container) {
  throw new Error("OasisEditor: missing mount target #oasis-editor-root");
}

installEditorDebugControl();

render(() => OasisSiteApp(), container);
