"use client";
// Self-hosted Monaco: the editor is bundled with the app instead of being
// loaded from a CDN, so examinations do not depend on third-party hosts.
import { loader } from "@monaco-editor/react";
// monaco-editor ≥ 0.55: lean API entry + per-language registrations (only C++ and Python are bundled)
import * as monaco from "monaco-editor/editor";
import "monaco-editor/languages/definitions/cpp/register";
import "monaco-editor/languages/definitions/python/register";

declare global {
  interface Window {
    MonacoEnvironment?: { getWorker: (id: string, label: string) => Worker };
  }
}

if (typeof window !== "undefined" && !window.MonacoEnvironment) {
  window.MonacoEnvironment = {
    getWorker: () => new Worker(new URL("monaco-editor/editor/editor.worker.js", import.meta.url), { type: "module" }),
  };
}

monaco.editor.defineTheme("dalaoqu-dark", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "6f7d74", fontStyle: "italic" },
    { token: "keyword", foreground: "9fd3b4" },
    { token: "string", foreground: "e2c08d" },
    { token: "number", foreground: "d6a3e0" },
  ],
  colors: {
    "editor.background": "#14181a",
    "editor.foreground": "#dfe5e0",
    "editorLineNumber.foreground": "#4b5650",
    "editorLineNumber.activeForeground": "#9aa69e",
    "editor.lineHighlightBackground": "#1b2023",
    "editor.selectionBackground": "#2f4a3c",
    "editorCursor.foreground": "#9fd3b4",
    "editorIndentGuide.background1": "#242b2e",
    "editorWidget.background": "#1b2023",
  },
});

loader.config({ monaco });

export { monaco };
