import { createClient, type Client } from "@osdk/client";
import { LocalFoundryV2Engine } from "./local-foundry-v2";
import { isTauriHostAvailable, tauriOsdkProxy } from "./tauri-ipc";

export const DEFAULT_PYLORI_OSDK_URL = "http://127.0.0.1:8788";
export const DEFAULT_PYLORI_ONTOLOGY_RID = "ri.ontology.yataverse.ontology.pylori";

export type PyloriRoute = "yataverse-loopback" | "local-inprocess";

export interface PyloriRouteState {
  route: PyloriRoute;
  fallbackReason: string | null;
}

export interface PyloriClientBundle {
  client: Client;
  engine: LocalFoundryV2Engine;
  getRouteState: () => PyloriRouteState;
  subscribeRoute: (listener: () => void) => () => void;
  runWithBoundRoute: <T>(route: PyloriRoute, fn: () => Promise<T>) => Promise<T>;
}

/** External publication / approval-gate changes remain fail-closed until Legal & owner publication wire is enabled. */
const LIVE_PUBLICATION_ACTIONS = new Set([
  "set-aozora-post-approval",
  "setAozoraPostApproval",
  "update-awareness-guide-legal-status",
  "updateAwarenessGuideLegalStatus",
]);

/** Personal journey steps are strictly device-only and never allowed to traverse yataverse-loopback. */
const DEVICE_ONLY_LOCAL_ACTIONS = new Set([
  "record-personal-journey-step",
  "recordPersonalJourneyStep",
]);

function extractActionNameFromPath(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[4] === "actions" && parts[5] && parts[6] === "apply") {
    return parts[5];
  }
  return null;
}

function isMutatingActionRequest(method: string, pathname: string, parsedBody: unknown): boolean {
  if (method !== "POST" || !pathname.includes("/actions/")) {
    return false;
  }
  const mode = (parsedBody as { options?: { mode?: string } } | undefined)?.options?.mode;
  return mode !== "VALIDATE_ONLY";
}

export function createPyloriOsdkClient(options?: {
  baseUrl?: string;
  ontologyRid?: string;
  engine?: LocalFoundryV2Engine;
  preferTauriBridge?: boolean;
  livePublicationWireEnabled?: boolean;
  onRouteChange?: (state: PyloriRouteState) => void;
}): PyloriClientBundle {
  const engine = options?.engine ?? new LocalFoundryV2Engine();
  const baseUrl = options?.baseUrl ?? DEFAULT_PYLORI_OSDK_URL;
  const ontologyRid = options?.ontologyRid ?? DEFAULT_PYLORI_ONTOLOGY_RID;
  const localFetch = engine.createFetch();
  const routeListeners = new Set<() => void>();

  let activeBoundRoute: PyloriRoute | null = null;
  let routeState: PyloriRouteState = {
    route: "local-inprocess",
    fallbackReason: isTauriHostAvailable()
      ? null
      : "ブラウザ / テストモード (インプロセス Foundry v2・端末内専用 PHI 境界)",
  };

  const updateRoute = (next: PyloriRouteState) => {
    if (routeState.route !== next.route || routeState.fallbackReason !== next.fallbackReason) {
      routeState = next;
      options?.onRouteChange?.(routeState);
      for (const listener of routeListeners) {
        listener();
      }
    }
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const useTauri = (options?.preferTauriBridge ?? true) && isTauriHostAvailable();
    const boundRoute = activeBoundRoute;
    const urlStr =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr, baseUrl);
    const method = (init?.method ?? "GET").toUpperCase();
    const parsedBody =
      typeof init?.body === "string" && init.body.trim().length > 0
        ? JSON.parse(init.body)
        : undefined;
    const isMutating = isMutatingActionRequest(method, url.pathname, parsedBody);
    const actionName = extractActionNameFromPath(url.pathname);
    const liveWireEnabled = options?.livePublicationWireEnabled ?? false;

    if (
      boundRoute === "yataverse-loopback" &&
      ((actionName && DEVICE_ONLY_LOCAL_ACTIONS.has(actionName)) ||
        url.pathname.includes("/objects/PyloriPersonalJourneyStep"))
    ) {
      throw new Error(
        "DEVICE_ONLY_SYNC_FORBIDDEN: 個人チェックリスト (PyloriPersonalJourneyStep) は端末内完結データであり yataverse-loopback への同期・送信は禁止されています。",
      );
    }

    if (
      isMutating &&
      boundRoute === "yataverse-loopback" &&
      actionName &&
      LIVE_PUBLICATION_ACTIONS.has(actionName) &&
      !liveWireEnabled
    ) {
      throw new Error(
        `LIVE_PUBLICATION_WIRE_CLOSED: ${actionName} の外部公開連携は Legal 確認・オーナー公開配線有効化まで fail-closed で閉鎖されています。`,
      );
    }

    if (!useTauri) {
      if (boundRoute === "yataverse-loopback") {
        throw new Error(
          "ROUTE_UNAVAILABLE_FAIL_CLOSED: yataverse-loopback 接続が利用できないため別経路への書き込みを中止しました。",
        );
      }
      return localFetch(input, init);
    }

    try {
      const proxied = await tauriOsdkProxy({
        method,
        path: `${url.pathname}${url.search}`,
        body: parsedBody,
        expectedRoute: boundRoute ?? undefined,
      });
      const actualRoute: PyloriRoute =
        proxied.route === "yataverse-loopback" ? "yataverse-loopback" : "local-inprocess";

      if (boundRoute && actualRoute !== boundRoute) {
        throw new Error(
          `ROUTE_MISMATCH_FAIL_CLOSED: 事前検証時の接続先 (${boundRoute}) と異なる経路 (${actualRoute}) への変更を拒否しました。`,
        );
      }

      if (proxied.status < 500) {
        updateRoute({
          route: actualRoute,
          fallbackReason: proxied.fallbackReason ?? null,
        });
      }

      return new Response(JSON.stringify(proxied.body), {
        status: proxied.status,
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      if (boundRoute === "yataverse-loopback" || isMutating) {
        throw error instanceof Error
          ? error
          : new Error(`ROUTE_UNAVAILABLE_FAIL_CLOSED: ${String(error)}`);
      }
      updateRoute({
        route: "local-inprocess",
        fallbackReason: error instanceof Error ? error.message : String(error),
      });
      return localFetch(input, init);
    }
  };

  const client = createClient(
    baseUrl,
    ontologyRid,
    async () => "local-host-mediated",
    undefined,
    fetchImpl,
  );

  return {
    client,
    engine,
    getRouteState: () => routeState,
    subscribeRoute: (listener) => {
      routeListeners.add(listener);
      return () => routeListeners.delete(listener);
    },
    runWithBoundRoute: async (route, fn) => {
      const previous = activeBoundRoute;
      activeBoundRoute = route;
      try {
        return await fn();
      } finally {
        activeBoundRoute = previous;
      }
    },
  };
}
