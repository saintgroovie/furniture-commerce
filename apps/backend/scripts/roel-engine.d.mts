export function source(env: NodeJS.ProcessEnv): {
  live: boolean; base: string; registry: string; user: string; pass: string;
} | null;
export function binding(order: unknown, src: unknown): unknown;
export function preview(order: unknown, env: NodeJS.ProcessEnv, transport?: typeof fetch, signal?: AbortSignal):
  Promise<{ state: string; source?: string; report?: Record<string, unknown> }>;
