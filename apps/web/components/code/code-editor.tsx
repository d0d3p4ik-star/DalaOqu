"use client";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { OnMount } from "@monaco-editor/react";

export interface CodeEditorProps {
  value: string;
  onChange: (v: string) => void;
  language: "CPP" | "PYTHON";
  height?: number | string;
  readOnly?: boolean;
  onMount?: OnMount;
  /** Light theme for teacher forms, dark for the exam IDE. */
  theme?: "dark" | "light";
}

function Loading({ height }: { height?: number | string }) {
  return (
    <div className="flex items-center justify-center bg-[#14181a] text-[12.5px] text-[#9aa69e]" style={{ height: height ?? 320 }}>
      <Loader2 className="mr-2 size-4 animate-spin" /> Monaco…
    </div>
  );
}

const Inner = dynamic(
  async () => {
    await import("./monaco-setup");
    const { default: Editor } = await import("@monaco-editor/react");
    return function MonacoInner(p: CodeEditorProps) {
      return (
        <Editor
          height={p.height ?? 320}
          language={p.language === "CPP" ? "cpp" : "python"}
          theme={p.theme === "light" ? "vs" : "dalaoqu-dark"}
          value={p.value}
          onChange={(v) => p.onChange(v ?? "")}
          onMount={p.onMount}
          loading={<Loading height={p.height} />}
          options={{
            readOnly: p.readOnly,
            fontFamily: "var(--font-mono), 'JetBrains Mono', Consolas, monospace",
            fontSize: 14,
            lineHeight: 21,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            tabSize: 4,
            insertSpaces: true,
            autoIndent: "full",
            renderLineHighlight: "line",
            smoothScrolling: true,
            automaticLayout: true,
            padding: { top: 12, bottom: 12 },
            quickSuggestions: false,
            suggestOnTriggerCharacters: false,
            wordBasedSuggestions: "off",
            parameterHints: { enabled: false },
            contextmenu: false,
          }}
        />
      );
    };
  },
  { ssr: false, loading: () => <Loading /> },
);

/** Monaco code editor (C++ / Python). Autocomplete is disabled on purpose for examinations. */
export function CodeEditor(props: CodeEditorProps) {
  return <Inner {...props} />;
}
