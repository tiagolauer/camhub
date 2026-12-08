"use client";

import { useState } from "react";

const FEEDBACK_MS = 2000;

enum CopyState {
  Idle = "idle",
  Copied = "copied",
  Failed = "failed",
}

const LABEL: Record<CopyState, string> = {
  [CopyState.Idle]: "Copiar descrição",
  [CopyState.Copied]: "Copiado",
  [CopyState.Failed]: "Não foi possível copiar",
};

export const CopyButton = ({ text }: { readonly text: string }) => {
  const [state, setState] = useState(CopyState.Idle);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState(CopyState.Copied);
    } catch (cause) {
      console.warn("Clipboard write failed", cause);
      setState(CopyState.Failed);
    }
    setTimeout(() => setState(CopyState.Idle), FEEDBACK_MS);
  };

  return (
    <button type="button" className="button" onClick={copy} aria-live="polite">
      {LABEL[state]}
    </button>
  );
};
