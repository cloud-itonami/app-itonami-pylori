export interface TauriOsdkProxyRequest {
  method: string;
  path: string;
  body?: unknown;
  expectedRoute?: string;
}

export interface TauriOsdkProxyResponse {
  status: number;
  route: string;
  body: unknown;
  fallbackReason?: string | null;
}

export interface PyloriProfileSummary {
  profileName: string;
  catalogExists: boolean;
  sourcesExists: boolean;
  yakuwariAsciiOnly: boolean;
}

export interface PyloriProfileInventory {
  profilesRoot: string;
  checkedAt: string;
  profiles: PyloriProfileSummary[];
}

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export function isTauriHostAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.__TAURI_INTERNALS__?.invoke === "function";
}

export async function tauriOsdkProxy(
  request: TauriOsdkProxyRequest,
): Promise<TauriOsdkProxyResponse> {
  const invoke = window.__TAURI_INTERNALS__?.invoke;
  if (!invoke) {
    throw new Error("TAURI_HOST_UNAVAILABLE");
  }
  return invoke<TauriOsdkProxyResponse>("pylori_osdk_request", { request });
}

export async function tauriProfileInventory(): Promise<PyloriProfileInventory | null> {
  const invoke = window.__TAURI_INTERNALS__?.invoke;
  if (!invoke) return null;
  return invoke<PyloriProfileInventory>("pylori_profile_inventory");
}
