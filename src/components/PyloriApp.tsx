import { useCallback, useEffect, useState } from "react";
import { useOsdkTheme } from "@osdk/react-components/experimental/theme";
import {
  PyloriAozoraDraft,
  PyloriAuditRecord,
  PyloriAwarenessGuide,
  PyloriDiagnosticMethod,
  PyloriDistributionPlan,
  PyloriEradicationRegimen,
  PyloriEvidenceSource,
  PyloriPersonalJourneyStep,
  PyloriPharmacySopAsset,
  PyloriProgramDomain,
  clearPersonalJourneySteps,
  createAwarenessGuide,
  draftAozoraPost,
  recordPersonalJourneyStep,
  registerEvidenceSource,
} from "@itonami/pylori-sdk";
import { DISCLAIMER_AS_OF, NON_MEDICAL_DISCLAIMER } from "../../ontology/seed";
import type { PyloriClientBundle, PyloriRouteState } from "../lib/pylori-osdk-client";
import { NON_MEDICAL_BOUNDARY_MATRIX } from "../lib/semantic-ui-bridge";
import { tauriProfileInventory, type PyloriProfileInventory } from "../lib/tauri-ipc";
import {
  PyloriActionConfirmDialog,
  type PyloriValidationPreview,
} from "./PyloriActionConfirmDialog";

type SurfaceMode = "public-user" | "operator-internal";
type TabKey = "awareness" | "journey" | "catalog" | "pharmacy-supply" | "profiles-audit";

type Row = Record<string, unknown>;

interface PyloriViewState {
  domains: Row[];
  sources: Row[];
  guides: Row[];
  aozoraDrafts: Row[];
  diagnostics: Row[];
  regimens: Row[];
  pharmacyAssets: Row[];
  distributionPlans: Row[];
  journeySteps: Row[];
  audits: Row[];
}

const EMPTY_STATE: PyloriViewState = {
  domains: [],
  sources: [],
  guides: [],
  aozoraDrafts: [],
  diagnostics: [],
  regimens: [],
  pharmacyAssets: [],
  distributionPlans: [],
  journeySteps: [],
  audits: [],
};

function badgeClass(status: string): string {
  const s = status.toLowerCase();
  if (["verified", "legal-approved", "owner-approved", "approved-ready", "active-spec", "applied", "valid"].includes(s)) {
    return "pylori-badge pylori-badge--ok";
  }
  if (["unverified", "draft", "legal-pending", "owner-pending", "citation-verification-pending", "schema-draft-unverified"].includes(s)) {
    return "pylori-badge pylori-badge--warn";
  }
  return "pylori-badge pylori-badge--danger";
}

function extractValidationPreview(
  res: unknown,
  previewLines: string[],
): PyloriValidationPreview {
  const payload = res as {
    result?: string;
    submissionCriteria?: Array<{ configuredFailureMessage?: string }>;
    validation?: {
      result?: string;
      submissionCriteria?: Array<{ configuredFailureMessage?: string }>;
    };
  };
  const v = payload?.validation ?? payload;
  if (v && v.result !== "VALID") {
    const reason =
      v.submissionCriteria?.find((c) => c.configuredFailureMessage)?.configuredFailureMessage ??
      "OSDK VALIDATE_ONLY で拒否されました。";
    return { valid: false, reason };
  }
  return { valid: true, previewLines };
}

export interface PyloriAppProps {
  bundle: PyloriClientBundle;
  allowOperatorMode?: boolean;
}

export function PyloriApp({ bundle, allowOperatorMode }: PyloriAppProps) {
  const { resolvedTheme, setTheme } = useOsdkTheme();
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("public-user");
  const [tab, setTab] = useState<TabKey>("awareness");
  const [data, setData] = useState<PyloriViewState>(EMPTY_STATE);
  const [routeState, setRouteState] = useState<PyloriRouteState>(bundle.getRouteState());
  const [profileInventory, setProfileInventory] = useState<PyloriProfileInventory | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Awareness guide inputs
  const [guideSummaryInput, setGuideSummaryInput] = useState(
    "公的ガイドラインに基づき、一般的な検査の選択肢と受診前準備のポイントを整理する下書きです。",
  );

  // Aozora draft inputs
  const [aozoraChannelInput, setAozoraChannelInput] = useState("aozora.app");

  // Journey step inputs (device-only, zero PHI)
  const [journeyCategory, setJourneyCategory] = useState("pre-visit");
  const [journeyNoteInput, setJourneyNoteInput] = useState(
    "この内容は端末の外に送られません（受診前の整理メモ）",
  );

  // Source registration auxiliary input
  const [sourcePublisherInput, setSourcePublisherInput] = useState("World Health Organization");

  const refreshAll = useCallback(async () => {
    setLoadError(null);
    try {
      const [
        domains,
        sources,
        guides,
        aozoraDrafts,
        diagnostics,
        regimens,
        pharmacyAssets,
        distributionPlans,
        journeySteps,
        audits,
      ] = await Promise.all([
        bundle.client(PyloriProgramDomain).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriEvidenceSource).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriAwarenessGuide).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriAozoraDraft).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriDiagnosticMethod).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriEradicationRegimen).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriPharmacySopAsset).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriDistributionPlan).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriPersonalJourneyStep).fetchPage({ $pageSize: 50 }),
        bundle.client(PyloriAuditRecord).fetchPage({ $pageSize: 50 }),
      ]);
      setData({
        domains: domains.data as unknown as Row[],
        sources: sources.data as unknown as Row[],
        guides: guides.data as unknown as Row[],
        aozoraDrafts: aozoraDrafts.data as unknown as Row[],
        diagnostics: diagnostics.data as unknown as Row[],
        regimens: regimens.data as unknown as Row[],
        pharmacyAssets: pharmacyAssets.data as unknown as Row[],
        distributionPlans: distributionPlans.data as unknown as Row[],
        journeySteps: journeySteps.data as unknown as Row[],
        audits: audits.data as unknown as Row[],
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [bundle]);

  useEffect(() => {
    void refreshAll();
    const unsubEngine = bundle.engine.subscribe(() => {
      void refreshAll();
    });
    const unsubRoute = bundle.subscribeRoute(() => {
      setRouteState(bundle.getRouteState());
    });
    void tauriProfileInventory()
      .then((inv) => {
        if (inv) setProfileInventory(inv);
      })
      .catch(() => undefined);

    return () => {
      unsubEngine();
      unsubRoute();
    };
  }, [bundle, refreshAll]);

  const isDark = resolvedTheme === "dark";
  const operatorModeEnabled =
    allowOperatorMode ?? import.meta.env?.VITE_PYLORI_OPERATOR_MODE === "true";
  const isOperatorMode = operatorModeEnabled && surfaceMode === "operator-internal";
  const verifiedSourceIds = new Set(
    data.sources
      .filter((s) => String(s.verificationStatus ?? "") === "verified")
      .map((s) => String(s.sourceId)),
  );
  const publicApprovedGuides = data.guides.filter(
    (g) =>
      String(g.legalGateStatus ?? "") === "legal-approved" &&
      verifiedSourceIds.has(String(g.sourceId)),
  );
  const visibleGuides = isOperatorMode ? data.guides : publicApprovedGuides;

  function toggleSurfaceMode() {
    if (isOperatorMode) {
      setSurfaceMode("public-user");
      if (tab !== "awareness" && tab !== "journey") {
        setTab("awareness");
      }
    } else {
      setSurfaceMode("operator-internal");
    }
  }

  return (
    <div className="pylori-shell">
      <div className="pylori-disclaimer" role="note" aria-label="非医療行為の免責表示">
        {NON_MEDICAL_DISCLAIMER}
      </div>

      <header className="pylori-header">
        <div className="pylori-brand">
          <h1>Pylori — ピロリ菌 啓発・受診準備 Itonami App</h1>
          <p>
            {isOperatorMode ? (
              <>
                内部運用ビュー · restricted-wasm-v1 · 6 Bot Profile 統括 · Palantir OSDK (
                <span className="pylori-mono">ri.ontology.yataverse.ontology.pylori</span>) · PHI 端末内完結
              </>
            ) : (
              <>
                一般向け受診準備・啓発ビュー · この内容は端末の外に送られません (PHI 外部送信遮断)
              </>
            )}
          </p>
        </div>
        <div className="pylori-header-controls">
          <span
            className={
              routeState.route === "yataverse-loopback"
                ? "pylori-badge pylori-badge--ok"
                : "pylori-badge pylori-badge--warn"
            }
          >
            経路: {routeState.route}
          </span>
          {operatorModeEnabled && (
            <button
              type="button"
              className="pylori-btn"
              aria-pressed={isOperatorMode}
              onClick={toggleSurfaceMode}
            >
              {isOperatorMode ? "利用者表示へ戻す" : "内部台帳・運用モードへ切替"}
            </button>
          )}
          <button
            type="button"
            className="pylori-btn"
            onClick={() => setTheme(isDark ? "light" : "dark")}
          >
            {isDark ? "ライトテーマへ切替" : "ダークテーマへ切替"}
          </button>
        </div>
      </header>

      {isOperatorMode && (
        <div role="note" className="pylori-alert" style={{ marginBottom: "0.75rem" }}>
          内部台帳・運用モード表示中: 未承認ドラフト・Aozora 承認台帳・検査/製剤カタログ・薬剤師/配布計画・監査ログは一般利用者画面には表示されません。
        </div>
      )}

      <nav className="pylori-nav" aria-label="Pylori セクション">
        {(
          (isOperatorMode
            ? [
                ["awareness", "内部ドラフト・Aozora 承認台帳"],
                ["journey", "受診前チェックリスト（端末内）"],
                ["catalog", "検査・製剤カタログ（内部台帳）"],
                ["pharmacy-supply", "薬剤師・配布計画（内部台帳）"],
                ["profiles-audit", "6 Bot Profile・監査（内部台帳）"],
              ]
            : [
                ["awareness", "一般向けガイド"],
                ["journey", "受診前チェックリスト（端末内）"],
              ]) as Array<[TabKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? "pylori-btn pylori-btn--active" : "pylori-btn"}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {loadError && (
        <div role="alert" className="pylori-alert">
          OSDK 読み込みエラー: {loadError}
        </div>
      )}

      <section className="pylori-kpi-grid" aria-label="Pylori プログラム概要">
        {isOperatorMode ? (
          <>
            <div className="pylori-card">
              <div className="pylori-muted">Bot Profile</div>
              <div className="pylori-kpi-value">{data.domains.length}</div>
              <div className="pylori-muted">propose-only / 医療行為遮断</div>
            </div>
            <div className="pylori-card">
              <div className="pylori-muted">一次資料台帳</div>
              <div className="pylori-kpi-value">{data.sources.length}</div>
              <div className="pylori-muted">
                検証済 {data.sources.filter((s) => s.verificationStatus === "verified").length} 件
              </div>
            </div>
            <div className="pylori-card">
              <div className="pylori-muted">啓蒙ガイド / Aozora 草稿</div>
              <div className="pylori-kpi-value">
                {data.guides.length} / {data.aozoraDrafts.length}
              </div>
              <div className="pylori-muted">Legal + オーナー承認必須</div>
            </div>
            <div className="pylori-card">
              <div className="pylori-muted">端末内チェック項目</div>
              <div className="pylori-kpi-value">{data.journeySteps.length}</div>
              <div className="pylori-muted">この内容は端末の外に送られません</div>
            </div>
          </>
        ) : (
          <>
            <div className="pylori-card">
              <div className="pylori-muted">公開承認済みガイド</div>
              <div className="pylori-kpi-value">{publicApprovedGuides.length}</div>
              <div className="pylori-muted">一次資料検証 + Legal 確認済のみ</div>
            </div>
            <div className="pylori-card">
              <div className="pylori-muted">受診前チェック項目（端末内）</div>
              <div className="pylori-kpi-value">{data.journeySteps.length}</div>
              <div className="pylori-muted">この内容は端末の外に送られません</div>
            </div>
          </>
        )}
      </section>

      {loading ? (
        <div role="status" className="pylori-card">
          OSDK データを読み込み中...
        </div>
      ) : (
        <>
          {tab === "awareness" && (
            <section className="pylori-card" aria-label="啓蒙・受診ガイド">
              <h2>
                {isOperatorMode
                  ? "一般向け啓蒙ガイド（未承認ドラフト・承認台帳含む）"
                  : "公的資料に基づく一般向け啓発・受診ガイド"}
              </h2>
              {visibleGuides.length === 0 ? (
                <p role="status" className="pylori-muted">
                  現在、一次資料の公式 URL・引用検証および Legal 確認が完了した公開済みガイドはありません。公開準備が整うまで未検証ドラフトは表示されません。受診や症状に関する判断は医療機関・医師へご相談ください。
                </p>
              ) : (
                <div className="pylori-table-wrap">
                  <table className="pylori-table">
                    <thead>
                      <tr>
                        <th>タイトル</th>
                        <th>対象</th>
                        <th>Legal 状態</th>
                        <th>公開状態</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleGuides.map((g) => (
                        <tr key={String(g.guideId)}>
                          <td>
                            <strong>{String(g.title)}</strong>
                            <div className="pylori-muted">{String(g.summaryText)}</div>
                          </td>
                          <td>{String(g.targetAudience)}</td>
                          <td>
                            <span className={badgeClass(String(g.legalGateStatus))}>
                              {String(g.legalGateStatus)}
                            </span>
                          </td>
                          <td>
                            <span className={badgeClass(String(g.status))}>{String(g.status)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {isOperatorMode && (
                <>
                  <div className="pylori-action-row">
                    <div className="pylori-field">
                      <label htmlFor="pylori-guide-summary">解説要約 (医療行為・効能断定禁止)</label>
                      <input
                        id="pylori-guide-summary"
                        className="pylori-input"
                        type="text"
                        value={guideSummaryInput}
                        onChange={(e) => setGuideSummaryInput(e.target.value)}
                      />
                    </div>
                  </div>
                  <PyloriActionConfirmDialog
                    title="啓蒙ガイド下書きを作成"
                    triggerLabel="啓蒙ガイド下書きを作成 (OSDK)"
                    textLabel="ガイドタイトル"
                    initialText="除菌後の判定検査を忘れずに受ける理由（下書き）"
                    getCurrentRoute={() => bundle.getRouteState().route}
                    runWithBoundRoute={bundle.runWithBoundRoute}
                    buildParameters={(titleText) => ({
                      domainId: "domain:pylori-awareness",
                      sourceId: "src:who-gastric-cancer-fact",
                      title: titleText,
                      summaryText: guideSummaryInput,
                      disclaimerText: NON_MEDICAL_DISCLAIMER,
                      targetAudience: "general-public",
                    })}
                    validateDryRun={async (params) => {
                      const res = await bundle
                        .client(createAwarenessGuide)
                        .applyAction(params, { $validateOnly: true });
                      return extractValidationPreview(res, [
                        `タイトル: ${params.title}`,
                        "状態: draft / legal-pending（Legal 確認後に有効化）",
                      ]);
                    }}
                    applyAction={async (params) => {
                      await bundle.client(createAwarenessGuide).applyAction(params);
                    }}
                  />

                  <h3 style={{ marginTop: "1.25rem" }}>Aozora.app 啓発投稿草稿（X / LinkedIn 等禁止・三段階承認）</h3>
                  <div className="pylori-table-wrap">
                    <table className="pylori-table">
                      <thead>
                        <tr>
                          <th>ID / チャネル</th>
                          <th>本文</th>
                          <th>一次資料</th>
                          <th>Legal / オーナー</th>
                          <th>状態</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.aozoraDrafts.map((d) => (
                          <tr key={String(d.draftId)}>
                            <td>
                              <span className="pylori-mono">{String(d.draftId)}</span>
                              <div>{String(d.channel)}</div>
                            </td>
                            <td>{String(d.postBody)}</td>
                            <td>{d.sourceVerified ? "verified" : "unverified"}</td>
                            <td>
                              {String(d.legalGateStatus)} / {String(d.ownerApprovalStatus)}
                            </td>
                            <td>
                              <span className={badgeClass(String(d.status))}>{String(d.status)}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pylori-action-row">
                    <div className="pylori-field">
                      <label htmlFor="pylori-aozora-channel">発信チャネル (aozora.app のみ)</label>
                      <input
                        id="pylori-aozora-channel"
                        className="pylori-input"
                        type="text"
                        value={aozoraChannelInput}
                        onChange={(e) => setAozoraChannelInput(e.target.value)}
                      />
                    </div>
                  </div>
                  <PyloriActionConfirmDialog
                    title="Aozora.app 啓発草稿を作成"
                    triggerLabel="Aozora.app 草稿を作成 (OSDK)"
                    textLabel="Aozora.app 投稿下書き本文"
                    initialText={`【啓発下書き】ピロリ菌検査から除菌後判定までの流れは公的資料を確認のうえ医師にご相談ください。医師の診断に代わるものではありません（一般情報・${DISCLAIMER_AS_OF}）※ボットが草稿を作成し、運営者が確認した投稿です`}
                    getCurrentRoute={() => bundle.getRouteState().route}
                    runWithBoundRoute={bundle.runWithBoundRoute}
                    buildParameters={(postBody) => ({
                      domainId: "domain:pylori-awareness",
                      guideId: "guide:what-is-h-pylori",
                      sourceId: "src:who-gastric-cancer-fact",
                      channel: aozoraChannelInput,
                      postBody,
                      citationSummary: "src:who-gastric-cancer-fact (verification pending)",
                    })}
                    validateDryRun={async (params) => {
                      const res = await bundle
                        .client(draftAozoraPost)
                        .applyAction(params, { $validateOnly: true });
                      return extractValidationPreview(res, [
                        `チャネル: ${params.channel}`,
                        "承認ゲート: legal-pending / owner-pending / bot 明示確認（自動公開は行われません）",
                      ]);
                    }}
                    applyAction={async (params) => {
                      await bundle.client(draftAozoraPost).applyAction(params);
                    }}
                  />
                </>
              )}
            </section>
          )}

          {tab === "journey" && (
            <section className="pylori-card" aria-label="受診前チェックリスト（端末内）">
              <h2>受診前チェックリスト（この内容は端末の外に送られません · deviceOnlyFlag=true）</h2>
              <p className="pylori-muted">
                この内容は端末の外に送られません（端末内{" "}
                <span className="pylori-mono">local-inprocess</span> でのみ保持され、
                <span className="pylori-mono">yataverse-loopback</span>{" "}
                への送信・読み取りは対象型単位で遮断されます）。症状がある・つらいときは受診をお待ちにならず医療機関を受診してください。
              </p>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>区分</th>
                      <th>チェック項目</th>
                      <th>メモ</th>
                      <th>端末限定</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.journeySteps.map((s) => (
                      <tr key={String(s.stepId)}>
                        <td>{String(s.stepCategory)}</td>
                        <td>{String(s.title)}</td>
                        <td className="pylori-muted">{String(s.checklistNote)}</td>
                        <td>
                          <span className="pylori-badge pylori-badge--ok">
                            {s.deviceOnlyFlag ? "device-only" : "unknown"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pylori-action-row">
                <div className="pylori-field">
                  <label htmlFor="pylori-journey-category">進捗段階</label>
                  <select
                    id="pylori-journey-category"
                    className="pylori-input"
                    value={journeyCategory}
                    onChange={(e) => setJourneyCategory(e.target.value)}
                  >
                    <option value="pre-visit">受診前準備 (pre-visit)</option>
                    <option value="testing-literacy">検査種別の確認</option>
                    <option value="post-eradication-check">除菌後判定フォロー</option>
                  </select>
                </div>
                <div className="pylori-field">
                  <label htmlFor="pylori-journey-note">端末内メモ（個人情報入力禁止）</label>
                  <input
                    id="pylori-journey-note"
                    className="pylori-input"
                    type="text"
                    value={journeyNoteInput}
                    onChange={(e) => setJourneyNoteInput(e.target.value)}
                  />
                </div>
              </div>
              <PyloriActionConfirmDialog
                title="端末内チェック項目を追加"
                triggerLabel="端末内チェック項目を追加 (OSDK)"
                textLabel="チェック項目タイトル"
                initialText="服用中のお薬手帳を診察時に持参する"
                getCurrentRoute={() => bundle.getRouteState().route}
                runWithBoundRoute={bundle.runWithBoundRoute}
                buildParameters={(titleText) => ({
                  guideId: "guide:pre-visit-and-eradication-flow",
                  stepCategory: journeyCategory,
                  title: titleText,
                  checklistNote: journeyNoteInput,
                  completedFlag: false,
                  deviceOnlyFlag: true,
                })}
                validateDryRun={async (params) => {
                  const res = await bundle
                    .client(recordPersonalJourneyStep)
                    .applyAction(params, { $validateOnly: true });
                  return extractValidationPreview(res, [
                    `タイトル: ${params.title}`,
                    "保存先: 端末内のみ (deviceOnlyFlag=true / 外部非送信)",
                  ]);
                }}
                applyAction={async (params) => {
                  await bundle.client(recordPersonalJourneyStep).applyAction(params);
                }}
              />

              <div className="pylori-action-row" style={{ marginTop: "0.75rem" }}>
                <PyloriActionConfirmDialog
                  title="端末内チェックリストを一括削除"
                  triggerLabel="端末内データを一括削除 (OSDK)"
                  confirmLabel="端末内データを削除"
                  showTextInput={false}
                  triggerVariant="default"
                  disabled={data.journeySteps.length === 0}
                  getCurrentRoute={() => bundle.getRouteState().route}
                  runWithBoundRoute={bundle.runWithBoundRoute}
                  buildParameters={() => ({
                    domainId: "domain:pylori-awareness",
                    actionName: "clear-personal-journey-steps",
                    targetObjectType: "PyloriPersonalJourneyStep",
                    targetObjectId: "all-device-steps",
                    actorKind: "human",
                    actorName: "owner",
                    deviceOnlyFlag: true,
                  })}
                  validateDryRun={async (params) => {
                    const res = await bundle
                      .client(clearPersonalJourneySteps)
                      .applyAction(params, { $validateOnly: true });
                    return extractValidationPreview(res, [
                      `対象: 端末内チェック項目 ${data.journeySteps.length} 件と関連監査履歴`,
                      "操作: 端末内から完全削除します（外部送信は行いません）",
                    ]);
                  }}
                  applyAction={async (params) => {
                    await bundle.client(clearPersonalJourneySteps).applyAction(params);
                  }}
                />
              </div>
            </section>
          )}

          {isOperatorMode && tab === "catalog" && (
            <section className="pylori-card" aria-label="検査・製剤カタログ">
              <h2>検査カタログ（pylori-testing · 非診断）</h2>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>コード</th>
                      <th>検査法</th>
                      <th>検体 / 侵襲性</th>
                      <th>休薬・留意点</th>
                      <th>引用状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.diagnostics.map((d) => (
                      <tr key={String(d.methodId)}>
                        <td className="pylori-mono">{String(d.code)}</td>
                        <td>{String(d.displayName)}</td>
                        <td>
                          {String(d.specimenType)} / {String(d.invasiveness)}
                        </td>
                        <td className="pylori-muted">{String(d.ppiWashoutNote)}</td>
                        <td>
                          <span className={badgeClass(String(d.citationStatus))}>
                            {String(d.citationStatus)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 style={{ marginTop: "1rem" }}>除菌レジメン分類（pylori-formulary · 非処方）</h3>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>分類</th>
                      <th>地域文脈</th>
                      <th>構成枠</th>
                      <th>安全境界</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.regimens.map((r) => (
                      <tr key={String(r.regimenId)}>
                        <td>{String(r.regimenClass)}</td>
                        <td>{String(r.regionContext)}</td>
                        <td className="pylori-muted">{String(r.componentSummary)}</td>
                        <td>
                          <span className="pylori-badge pylori-badge--ok">
                            {String(r.prescriptiveBoundary)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 style={{ marginTop: "1rem" }}>一次資料台帳（`:url :unverified` は未検証扱い）</h3>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>資料キー</th>
                      <th>タイトル / 発行元</th>
                      <th>公式 URL</th>
                      <th>検証状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sources.map((src) => (
                      <tr key={String(src.sourceId)}>
                        <td className="pylori-mono">{String(src.sourceKey)}</td>
                        <td>
                          <strong>{String(src.title)}</strong>
                          <div className="pylori-muted">{String(src.publisher)}</div>
                        </td>
                        <td className="pylori-mono">{String(src.officialUrl)}</td>
                        <td>
                          <span className={badgeClass(String(src.verificationStatus))}>
                            {String(src.verificationStatus)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pylori-action-row">
                <div className="pylori-field">
                  <label htmlFor="pylori-source-publisher">発行機関・学会</label>
                  <input
                    id="pylori-source-publisher"
                    className="pylori-input"
                    type="text"
                    value={sourcePublisherInput}
                    onChange={(e) => setSourcePublisherInput(e.target.value)}
                  />
                </div>
              </div>
              <PyloriActionConfirmDialog
                title="一次資料候補を登録"
                triggerLabel="一次資料候補を登録 (OSDK)"
                textLabel="一次資料タイトル"
                initialText="IARC Helicobacter pylori Eradication Working Group Report"
                getCurrentRoute={() => bundle.getRouteState().route}
                runWithBoundRoute={bundle.runWithBoundRoute}
                buildParameters={(titleText) => ({
                  domainId: "domain:pylori-awareness",
                  title: titleText,
                  publisher: sourcePublisherInput,
                  publicationYear: 2024,
                })}
                validateDryRun={async (params) => {
                  const res = await bundle
                    .client(registerEvidenceSource)
                    .applyAction(params, { $validateOnly: true });
                  return extractValidationPreview(res, [
                    `タイトル: ${params.title}`,
                    "初期 URL 状態: unverified（公式 URL・quote 検証後に有効化）",
                  ]);
                }}
                applyAction={async (params) => {
                  await bundle.client(registerEvidenceSource).applyAction(params);
                }}
              />
            </section>
          )}

          {isOperatorMode && tab === "pharmacy-supply" && (
            <section className="pylori-card" aria-label="薬剤師・配布計画">
              <h2>薬剤師管理ワークフロー資産（pylori-pharmacy · 調剤/PHI 禁止）</h2>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>資産タイトル</th>
                      <th>カテゴリ</th>
                      <th>チェック概要</th>
                      <th>引用状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pharmacyAssets.map((a) => (
                      <tr key={String(a.assetId)}>
                        <td>{String(a.title)}</td>
                        <td>{String(a.category)}</td>
                        <td className="pylori-muted">{String(a.checklistSummary)}</td>
                        <td>
                          <span className={badgeClass(String(a.citationStatus))}>
                            {String(a.citationStatus)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 style={{ marginTop: "1rem" }}>配布計画・direct-first 調達候補（pylori-distribution · 購入/発送禁止）</h3>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>地域コード</th>
                      <th>需要根拠</th>
                      <th>配分・調達モデル</th>
                      <th>状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.distributionPlans.map((p) => (
                      <tr key={String(p.planId)}>
                        <td className="pylori-mono">{String(p.regionCode)}</td>
                        <td>{String(p.demandBasis)}</td>
                        <td className="pylori-muted">
                          {String(p.allocationStrategy)} / {String(p.procurementModel)}
                        </td>
                        <td>
                          <span className={badgeClass(String(p.status))}>{String(p.status)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {isOperatorMode && tab === "profiles-audit" && (
            <section className="pylori-card" aria-label="6 Bot Profile・監査">
              <h2>6 Bot Profile 編成（cloud-itonami/app-itonami-pylori）</h2>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>Profile</th>
                      <th>担当領域</th>
                      <th>周期</th>
                      <th>安全境界</th>
                      <th>カタログ / スクリプト</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.domains.map((dom) => (
                      <tr key={String(dom.domainId)}>
                        <td className="pylori-mono">{String(dom.profileName)}</td>
                        <td>{String(dom.domainJa)}</td>
                        <td>{String(dom.cadence)}</td>
                        <td>
                          <span className="pylori-badge pylori-badge--ok">
                            {String(dom.boundaryPolicy)}
                          </span>
                        </td>
                        <td className="pylori-mono">{String(dom.evidenceScript)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {profileInventory && (
                <p className="pylori-muted" style={{ marginTop: "0.75rem" }}>
                  Tauri Host Profile 検査 ({profileInventory.profilesRoot}):{" "}
                  {profileInventory.profiles.length} 件検出
                </p>
              )}

              <h3 style={{ marginTop: "1rem" }}>領域別 安全・法務境界マトリクス</h3>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>領域</th>
                      <th>許可範囲</th>
                      <th>遮断範囲 (:blocked)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {NON_MEDICAL_BOUNDARY_MATRIX.map((row) => (
                      <tr key={row.area}>
                        <td>
                          <strong>{row.area}</strong>
                        </td>
                        <td>{row.allowed}</td>
                        <td className="pylori-muted">{row.blocked}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 style={{ marginTop: "1rem" }}>OSDK 監査ログ（PyloriAuditRecord）</h3>
              <div className="pylori-table-wrap">
                <table className="pylori-table">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>対象</th>
                      <th>経路</th>
                      <th>要約</th>
                      <th>Digest</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.audits.map((a) => (
                      <tr key={String(a.auditId)}>
                        <td className="pylori-mono">{String(a.actionName)}</td>
                        <td className="pylori-mono">{String(a.targetObjectId)}</td>
                        <td>{String(a.route)}</td>
                        <td>{String(a.summary)}</td>
                        <td className="pylori-mono">{String(a.receiptDigestSha256).slice(0, 20)}...</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
