import type { Page } from "@playwright/test";

export function countFrames(
  page: Page,
  o?: { warmup?: number; total?: number; view?: number[] },
): Promise<{ fps: number; width: number; at: number[] }>;
