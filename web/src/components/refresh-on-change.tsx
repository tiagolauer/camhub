"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { err, ok, type Result } from "@/lib/result";

type RefreshOnChangeProps = {
  readonly url: string;
  readonly token: string;
  readonly renderedAt: number;
  readonly pollMs: number;
  readonly maxAgeMs: number;
};

type TokenBody = {
  readonly token: string;
};

const readToken = async (url: string): Promise<Result<string, string>> => {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return err(`Change check responded ${response.status}`);
    }
    const body: TokenBody = await response.json();
    return ok(body.token);
  } catch (cause) {
    return err(cause instanceof Error ? cause.message : "Change check failed");
  }
};

export const RefreshOnChange = ({ url, token, renderedAt, pollMs, maxAgeMs }: RefreshOnChangeProps) => {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const check = async () => {
      if (document.hidden) {
        return;
      }
      if (Date.now() - renderedAt >= maxAgeMs) {
        router.refresh();
        return;
      }
      const latest = await readToken(url);
      if (!active) {
        return;
      }
      if (!latest.ok) {
        console.warn(latest.error);
        return;
      }
      if (latest.value !== token) {
        router.refresh();
      }
    };

    const timer = setInterval(() => void check(), pollMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [router, url, token, renderedAt, pollMs, maxAgeMs]);

  return null;
};
