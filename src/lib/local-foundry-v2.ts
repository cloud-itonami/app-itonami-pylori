import ontologyBundle from "../../ontology/ontology.json";
import { createInitialPyloriSeed, NON_MEDICAL_DISCLAIMER, type PyloriSeedData } from "../../ontology/seed";
import {
  computeSyntheticReceiptDigest,
  validateActorKind,
  validateAozoraApprovalGate,
  validateAozoraChannel,
  validateDeviceOnlyJourney,
  validateMedicalBoundary,
  validateNoPhi,
} from "./semantic-ui-bridge";

export type PyloriObjectTypeName = keyof PyloriSeedData;

type WhereClause =
  | { type: "and"; value: WhereClause[] }
  | { type: "or"; value: WhereClause[] }
  | { type: "not"; value: WhereClause }
  | { type: "eq"; field: string; value: unknown }
  | { type: "gt" | "gte" | "lt" | "lte"; field: string; value: number | string }
  | { type: "contains" | "containsAllTermsInOrder" | "startsWith"; field: string; value: string };

const PK_FIELDS: Record<PyloriObjectTypeName, string> = {
  PyloriProgramDomain: "domainId",
  PyloriEvidenceSource: "sourceId",
  PyloriAwarenessGuide: "guideId",
  PyloriAozoraDraft: "draftId",
  PyloriDiagnosticMethod: "methodId",
  PyloriEradicationRegimen: "regimenId",
  PyloriPharmacySopAsset: "assetId",
  PyloriDistributionPlan: "planId",
  PyloriPersonalJourneyStep: "stepId",
  PyloriAuditRecord: "auditId",
};

const TITLE_FIELDS: Record<PyloriObjectTypeName, string> = {
  PyloriProgramDomain: "profileName",
  PyloriEvidenceSource: "title",
  PyloriAwarenessGuide: "title",
  PyloriAozoraDraft: "channel",
  PyloriDiagnosticMethod: "displayName",
  PyloriEradicationRegimen: "regimenClass",
  PyloriPharmacySopAsset: "title",
  PyloriDistributionPlan: "regionCode",
  PyloriPersonalJourneyStep: "title",
  PyloriAuditRecord: "summary",
};

const ACTION_ALIASES: Record<string, string> = {
  "register-evidence-source": "register-evidence-source",
  registerEvidenceSource: "register-evidence-source",
  "verify-evidence-source": "verify-evidence-source",
  verifyEvidenceSource: "verify-evidence-source",
  "create-awareness-guide": "create-awareness-guide",
  createAwarenessGuide: "create-awareness-guide",
  "update-awareness-guide-legal-status": "update-awareness-guide-legal-status",
  updateAwarenessGuideLegalStatus: "update-awareness-guide-legal-status",
  "draft-aozora-post": "draft-aozora-post",
  draftAozoraPost: "draft-aozora-post",
  "set-aozora-post-approval": "set-aozora-post-approval",
  setAozoraPostApproval: "set-aozora-post-approval",
  "upsert-diagnostic-method": "upsert-diagnostic-method",
  upsertDiagnosticMethod: "upsert-diagnostic-method",
  "upsert-eradication-regimen": "upsert-eradication-regimen",
  upsertEradicationRegimen: "upsert-eradication-regimen",
  "upsert-pharmacy-sop-asset": "upsert-pharmacy-sop-asset",
  upsertPharmacySopAsset: "upsert-pharmacy-sop-asset",
  "upsert-distribution-plan": "upsert-distribution-plan",
  upsertDistributionPlan: "upsert-distribution-plan",
  "record-personal-journey-step": "record-personal-journey-step",
  recordPersonalJourneyStep: "record-personal-journey-step",
  "clear-personal-journey-steps": "clear-personal-journey-steps",
  clearPersonalJourneySteps: "clear-personal-journey-steps",
  "record-audit": "record-audit",
  recordAudit: "record-audit",
};

const ACTION_TARGET_OBJECT: Record<string, PyloriObjectTypeName> = {
  "register-evidence-source": "PyloriEvidenceSource",
  "verify-evidence-source": "PyloriEvidenceSource",
  "create-awareness-guide": "PyloriAwarenessGuide",
  "update-awareness-guide-legal-status": "PyloriAwarenessGuide",
  "draft-aozora-post": "PyloriAozoraDraft",
  "set-aozora-post-approval": "PyloriAozoraDraft",
  "upsert-diagnostic-method": "PyloriDiagnosticMethod",
  "upsert-eradication-regimen": "PyloriEradicationRegimen",
  "upsert-pharmacy-sop-asset": "PyloriPharmacySopAsset",
  "upsert-distribution-plan": "PyloriDistributionPlan",
  "record-personal-journey-step": "PyloriPersonalJourneyStep",
  "clear-personal-journey-steps": "PyloriAuditRecord",
  "record-audit": "PyloriAuditRecord",
};

const CREATE_ACTIONS = new Set([
  "register-evidence-source",
  "create-awareness-guide",
  "draft-aozora-post",
  "upsert-diagnostic-method",
  "upsert-eradication-regimen",
  "upsert-pharmacy-sop-asset",
  "upsert-distribution-plan",
  "record-personal-journey-step",
  "clear-personal-journey-steps",
  "record-audit",
]);

function matchesWhere(row: Record<string, unknown>, where?: WhereClause): boolean {
  if (!where) return true;
  switch (where.type) {
    case "and":
      return where.value.every((child) => matchesWhere(row, child));
    case "or":
      return where.value.some((child) => matchesWhere(row, child));
    case "not":
      return !matchesWhere(row, where.value);
    case "eq":
      return row[where.field] === where.value;
    case "gt":
      return (row[where.field] as number | string) > where.value;
    case "gte":
      return (row[where.field] as number | string) >= where.value;
    case "lt":
      return (row[where.field] as number | string) < where.value;
    case "lte":
      return (row[where.field] as number | string) <= where.value;
    case "startsWith":
      return String(row[where.field] ?? "").startsWith(where.value);
    case "contains":
    case "containsAllTermsInOrder":
      return String(row[where.field] ?? "")
        .toLowerCase()
        .includes(where.value.toLowerCase());
    default:
      return true;
  }
}

function hydrateRow(
  objectType: PyloriObjectTypeName,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const pkField = PK_FIELDS[objectType];
  const titleField = TITLE_FIELDS[objectType];
  return {
    ...row,
    __apiName: objectType,
    __primaryKey: row[pkField],
    __title: String(row[titleField] ?? row[pkField] ?? ""),
  };
}

export class LocalFoundryV2Engine {
  private tables: PyloriSeedData;
  private listeners = new Set<() => void>();
  private seq = 1;

  constructor(initial?: PyloriSeedData) {
    this.tables = initial
      ? (JSON.parse(JSON.stringify(initial)) as PyloriSeedData)
      : createInitialPyloriSeed();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private nextId(prefix: string): string {
    const id = `${prefix}:${String(this.seq).padStart(4, "0")}`;
    this.seq += 1;
    return id;
  }

  getSnapshot(): PyloriSeedData {
    return JSON.parse(JSON.stringify(this.tables)) as PyloriSeedData;
  }

  private findByPk(
    objectType: PyloriObjectTypeName,
    pkValue: string,
  ): Record<string, unknown> | undefined {
    const pkField = PK_FIELDS[objectType];
    return this.tables[objectType].find((row) => String(row[pkField]) === pkValue);
  }

  private resolveTargetPk(params: Record<string, unknown>, primaryKeyField: string): string {
    const direct = params[primaryKeyField];
    if (typeof direct === "string" && direct.trim()) return direct.trim();
    const objParam = params.objectToModifyParameter;
    if (typeof objParam === "string" && objParam.trim()) return objParam.trim();
    if (objParam && typeof objParam === "object" && "$primaryKey" in (objParam as Record<string, unknown>)) {
      return String((objParam as Record<string, unknown>).$primaryKey);
    }
    for (const candidateKey of Object.keys(params)) {
      const value = params[candidateKey];
      if (typeof value === "string" && value.trim()) {
        if (candidateKey.toLowerCase().includes("pylori") || candidateKey === primaryKeyField) {
          return value.trim();
        }
      }
      if (value && typeof value === "object" && "$primaryKey" in (value as Record<string, unknown>)) {
        return String((value as Record<string, unknown>).$primaryKey);
      }
    }
    return "";
  }

  private validateTextFields(values: unknown[]): { valid: boolean; reason?: string } {
    for (const v of values) {
      const phi = validateNoPhi(v);
      if (!phi.valid) return phi;
      const med = validateMedicalBoundary(v);
      if (!med.valid) return med;
    }
    return { valid: true };
  }

  private validateAction(
    canonicalAction: string,
    params: Record<string, unknown>,
  ): { valid: boolean; reason?: string } {
    const actorCheck = validateActorKind(params.actorKind ?? "human");
    if (!actorCheck.valid) return actorCheck;

    switch (canonicalAction) {
      case "register-evidence-source": {
        const title = String(params.title ?? "").trim();
        if (!title) return { valid: false, reason: "出典タイトルが必須です。" };
        const domainId = String(params.domainId ?? "domain:pylori-awareness");
        if (!this.findByPk("PyloriProgramDomain", domainId)) {
          return { valid: false, reason: `プログラム領域 '${domainId}' が見つかりません。` };
        }
        return this.validateTextFields([title, params.publisher, params.quoteExcerpt]);
      }

      case "verify-evidence-source": {
        const sourceId = this.resolveTargetPk(params, "sourceId");
        const source = this.findByPk("PyloriEvidenceSource", sourceId);
        if (!source) return { valid: false, reason: `出典 '${sourceId}' が見つかりません。` };
        const url = String(params.officialUrl ?? "").trim();
        if (!url.startsWith("https://")) {
          return {
            valid: false,
            reason: `UNVERIFIED_SOURCE_URL: 検証済み一次資料は https:// 公式 URL が必須です (入力: '${url}')`,
          };
        }
        const quote = String(params.quoteExcerpt ?? "").trim();
        const retrieved = String(params.retrievedDate ?? "").trim();
        if (!quote || !retrieved) {
          return {
            valid: false,
            reason: "QUOTE_AND_DATE_REQUIRED: quoteExcerpt と retrievedDate の両方が必須です。",
          };
        }
        return this.validateTextFields([quote]);
      }

      case "create-awareness-guide": {
        const domainId = String(params.domainId ?? "domain:pylori-awareness");
        if (!this.findByPk("PyloriProgramDomain", domainId)) {
          return { valid: false, reason: `領域 '${domainId}' が存在しません。` };
        }
        const sourceId = String(params.sourceId ?? "");
        if (!this.findByPk("PyloriEvidenceSource", sourceId)) {
          return { valid: false, reason: `出典 '${sourceId}' が存在しません。` };
        }
        const title = String(params.title ?? "").trim();
        const summary = String(params.summaryText ?? "").trim();
        if (!title || !summary) {
          return { valid: false, reason: "title と summaryText は必須です。" };
        }
        const disclaimer = String(params.disclaimerText ?? NON_MEDICAL_DISCLAIMER).trim();
        if (!disclaimer.includes("診断") || !disclaimer.includes("医師")) {
          return {
            valid: false,
            reason: "DISCLAIMER_REQUIRED: 医療行為非該当の免責文言を含める必要があります。",
          };
        }
        return this.validateTextFields([title, summary, params.legalReviewerNote]);
      }

      case "update-awareness-guide-legal-status": {
        const guideId = this.resolveTargetPk(params, "guideId");
        if (!this.findByPk("PyloriAwarenessGuide", guideId)) {
          return { valid: false, reason: `啓蒙ガイド '${guideId}' が見つかりません。` };
        }
        const nextGate = String(params.legalGateStatus ?? "");
        if (!["legal-pending", "legal-approved", "legal-changes-requested"].includes(nextGate)) {
          return { valid: false, reason: `不正な legalGateStatus です: '${nextGate}'` };
        }
        return this.validateTextFields([params.legalReviewerNote]);
      }

      case "draft-aozora-post": {
        const channelCheck = validateAozoraChannel(params.channel);
        if (!channelCheck.valid) return channelCheck;
        const postBody = String(params.postBody ?? "").trim();
        if (!postBody) return { valid: false, reason: "postBody が必須です。" };
        const guideId = String(params.guideId ?? "");
        if (!this.findByPk("PyloriAwarenessGuide", guideId)) {
          return { valid: false, reason: `啓蒙ガイド '${guideId}' が存在しません。` };
        }
        const sourceId = String(params.sourceId ?? "");
        if (!this.findByPk("PyloriEvidenceSource", sourceId)) {
          return { valid: false, reason: `出典 '${sourceId}' が存在しません。` };
        }
        const textCheck = this.validateTextFields([postBody, params.citationSummary]);
        if (!textCheck.valid) return textCheck;
        if (params.status === "approved-ready" || params.status === "published") {
          return validateAozoraApprovalGate({
            channel: params.channel,
            legalGateStatus: params.legalGateStatus,
            ownerApprovalStatus: params.ownerApprovalStatus,
            sourceVerified: params.sourceVerified,
            nextStatus: params.status,
            postBody,
          });
        }
        return { valid: true };
      }

      case "set-aozora-post-approval": {
        const draftId = this.resolveTargetPk(params, "draftId");
        const draft = this.findByPk("PyloriAozoraDraft", draftId);
        if (!draft) return { valid: false, reason: `Aozora 草稿 '${draftId}' が見つかりません。` };
        const source = this.findByPk("PyloriEvidenceSource", String(draft.sourceId));
        const sourceVerified =
          typeof params.sourceVerified === "boolean"
            ? params.sourceVerified
            : String(source?.verificationStatus ?? "") === "verified" || Boolean(draft.sourceVerified);
        return validateAozoraApprovalGate({
          channel: params.channel ?? draft.channel,
          legalGateStatus: params.legalGateStatus ?? draft.legalGateStatus,
          ownerApprovalStatus: params.ownerApprovalStatus ?? draft.ownerApprovalStatus,
          sourceVerified,
          nextStatus: params.status ?? draft.status,
          postBody: params.postBody ?? draft.postBody,
        });
      }

      case "upsert-diagnostic-method": {
        const displayName = String(params.displayName ?? "").trim();
        if (!displayName) return { valid: false, reason: "displayName が必須です。" };
        return this.validateTextFields([displayName, params.ppiWashoutNote, params.usePhase]);
      }

      case "upsert-eradication-regimen": {
        const regimenClass = String(params.regimenClass ?? "").trim();
        if (!regimenClass) return { valid: false, reason: "regimenClass が必須です。" };
        if (String(params.prescriptiveBoundary ?? "non-prescriptive-reference-only") !== "non-prescriptive-reference-only") {
          return {
            valid: false,
            reason: "PRESCRIPTIVE_BOUNDARY_REQUIRED: レジメン登録は non-prescriptive-reference-only 固定です。",
          };
        }
        return this.validateTextFields([regimenClass, params.componentSummary, params.resistanceNote]);
      }

      case "upsert-pharmacy-sop-asset": {
        const title = String(params.title ?? "").trim();
        if (!title) return { valid: false, reason: "title が必須です。" };
        return this.validateTextFields([title, params.checklistSummary, params.pharmacovigilanceNote]);
      }

      case "upsert-distribution-plan": {
        const regionCode = String(params.regionCode ?? "").trim();
        if (!regionCode) return { valid: false, reason: "regionCode が必須です。" };
        return this.validateTextFields([regionCode, params.demandBasis, params.allocationStrategy]);
      }

      case "record-personal-journey-step": {
        return validateDeviceOnlyJourney({
          deviceOnlyFlag: params.deviceOnlyFlag ?? true,
          title: params.title,
          checklistNote: params.checklistNote,
        });
      }

      case "clear-personal-journey-steps": {
        return { valid: true };
      }

      case "record-audit":
      default:
        return this.validateTextFields([params.summary]);
    }
  }

  private applyMutation(
    canonicalAction: string,
    params: Record<string, unknown>,
  ): {
    domainId: string;
    targetType: PyloriObjectTypeName;
    targetId: string;
    summary: string;
    deviceOnlyFlag?: boolean;
  } {
    const now = new Date().toISOString();

    switch (canonicalAction) {
      case "register-evidence-source": {
        const sourceId = String(params.sourceId || this.nextId("src"));
        const domainId = String(params.domainId ?? "domain:pylori-awareness");
        this.tables.PyloriEvidenceSource.unshift({
          sourceId,
          domainId,
          sourceKey: String(params.sourceKey ?? sourceId),
          title: String(params.title),
          publisher: String(params.publisher ?? "Public Health Authority"),
          publicationYear: Number(params.publicationYear ?? 2024),
          officialUrl: "unverified",
          quoteExcerpt: "",
          retrievedDate: "",
          verificationStatus: "unverified",
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriEvidenceSource",
          targetId: sourceId,
          summary: `一次資料候補 '${String(params.title)}' を未検証状態で登録`,
        };
      }

      case "verify-evidence-source": {
        const sourceId = this.resolveTargetPk(params, "sourceId");
        const source = this.findByPk("PyloriEvidenceSource", sourceId)!;
        source.officialUrl = String(params.officialUrl);
        source.quoteExcerpt = String(params.quoteExcerpt);
        source.retrievedDate = String(params.retrievedDate);
        source.verificationStatus = "verified";
        source.updatedAt = now;
        return {
          domainId: String(source.domainId),
          targetType: "PyloriEvidenceSource",
          targetId: sourceId,
          summary: `一次資料 '${String(source.title)}' の公式 URL と引用を検証記録`,
        };
      }

      case "create-awareness-guide": {
        const guideId = String(params.guideId || this.nextId("guide"));
        const domainId = String(params.domainId ?? "domain:pylori-awareness");
        this.tables.PyloriAwarenessGuide.unshift({
          guideId,
          domainId,
          sourceId: String(params.sourceId),
          slug: String(params.slug ?? guideId),
          title: String(params.title),
          targetAudience: String(params.targetAudience ?? "general-public"),
          summaryText: String(params.summaryText),
          disclaimerText: String(params.disclaimerText ?? NON_MEDICAL_DISCLAIMER),
          legalGateStatus: "legal-pending",
          legalReviewerNote: String(params.legalReviewerNote ?? "Pending Legal boundary confirmation"),
          status: "draft",
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriAwarenessGuide",
          targetId: guideId,
          summary: `啓蒙ガイド下書き '${String(params.title)}' を作成 (legal-pending)`,
        };
      }

      case "update-awareness-guide-legal-status": {
        const guideId = this.resolveTargetPk(params, "guideId");
        const guide = this.findByPk("PyloriAwarenessGuide", guideId)!;
        guide.legalGateStatus = String(params.legalGateStatus);
        if (params.legalReviewerNote !== undefined) {
          guide.legalReviewerNote = String(params.legalReviewerNote);
        }
        if (params.status !== undefined) {
          guide.status = String(params.status);
        } else if (guide.legalGateStatus === "legal-approved") {
          guide.status = "legal-reviewed";
        }
        guide.updatedAt = now;
        return {
          domainId: String(guide.domainId),
          targetType: "PyloriAwarenessGuide",
          targetId: guideId,
          summary: `啓蒙ガイド '${String(guide.title)}' の Legal 状態 → ${String(guide.legalGateStatus)}`,
        };
      }

      case "draft-aozora-post": {
        const draftId = String(params.draftId || this.nextId("aozora"));
        const domainId = String(params.domainId ?? "domain:pylori-awareness");
        const sourceId = String(params.sourceId);
        const source = this.findByPk("PyloriEvidenceSource", sourceId);
        const sourceVerified = String(source?.verificationStatus ?? "") === "verified";
        this.tables.PyloriAozoraDraft.unshift({
          draftId,
          domainId,
          guideId: String(params.guideId),
          sourceId,
          channel: "aozora.app",
          postBody: String(params.postBody),
          citationSummary: String(params.citationSummary ?? `${sourceId} citation`),
          sourceVerified,
          legalGateStatus: "legal-pending",
          ownerApprovalStatus: "owner-pending",
          status: "draft",
          publishedRef: "",
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriAozoraDraft",
          targetId: draftId,
          summary: `Aozora.app 啓発草稿 ${draftId} を承認待ちとして作成`,
        };
      }

      case "set-aozora-post-approval": {
        const draftId = this.resolveTargetPk(params, "draftId");
        const draft = this.findByPk("PyloriAozoraDraft", draftId)!;
        const source = this.findByPk("PyloriEvidenceSource", String(draft.sourceId));
        if (params.legalGateStatus !== undefined) draft.legalGateStatus = String(params.legalGateStatus);
        if (params.ownerApprovalStatus !== undefined) {
          draft.ownerApprovalStatus = String(params.ownerApprovalStatus);
        }
        if (typeof params.sourceVerified === "boolean") {
          draft.sourceVerified = params.sourceVerified;
        } else if (source?.verificationStatus === "verified") {
          draft.sourceVerified = true;
        }
        if (params.status !== undefined) {
          draft.status = String(params.status);
        }
        draft.updatedAt = now;
        return {
          domainId: String(draft.domainId),
          targetType: "PyloriAozoraDraft",
          targetId: draftId,
          summary: `Aozora 草稿 ${draftId} 状態更新 (${String(draft.status)} / ${String(draft.legalGateStatus)} / ${String(draft.ownerApprovalStatus)})`,
        };
      }

      case "upsert-diagnostic-method": {
        const methodId = String(params.methodId || this.nextId("diag"));
        const domainId = String(params.domainId ?? "domain:pylori-testing");
        this.tables.PyloriDiagnosticMethod.unshift({
          methodId,
          domainId,
          sourceId: String(params.sourceId ?? "src:maastricht-vi-2022"),
          code: String(params.code ?? "DIAG"),
          displayName: String(params.displayName),
          specimenType: String(params.specimenType ?? "unspecified"),
          invasiveness: String(params.invasiveness ?? "non-invasive"),
          ppiWashoutNote: String(params.ppiWashoutNote ?? "参照確認待ち"),
          usePhase: String(params.usePhase ?? "general"),
          citationStatus: String(params.citationStatus ?? "citation-verification-pending"),
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriDiagnosticMethod",
          targetId: methodId,
          summary: `検査カタログ '${String(params.displayName)}' を登録`,
        };
      }

      case "upsert-eradication-regimen": {
        const regimenId = String(params.regimenId || this.nextId("reg"));
        const domainId = String(params.domainId ?? "domain:pylori-formulary");
        this.tables.PyloriEradicationRegimen.unshift({
          regimenId,
          domainId,
          sourceId: String(params.sourceId ?? "src:acg-2024-h-pylori"),
          regimenClass: String(params.regimenClass),
          regionContext: String(params.regionContext ?? "Global"),
          componentSummary: String(params.componentSummary ?? "参照枠"),
          durationDays: Number(params.durationDays ?? 0),
          resistanceNote: String(params.resistanceNote ?? "参照確認待ち"),
          prescriptiveBoundary: "non-prescriptive-reference-only",
          citationStatus: String(params.citationStatus ?? "citation-verification-pending"),
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriEradicationRegimen",
          targetId: regimenId,
          summary: `除菌レジメン分類 '${String(params.regimenClass)}' を登録`,
        };
      }

      case "upsert-pharmacy-sop-asset": {
        const assetId = String(params.assetId || this.nextId("pharm"));
        const domainId = String(params.domainId ?? "domain:pylori-pharmacy");
        this.tables.PyloriPharmacySopAsset.unshift({
          assetId,
          domainId,
          sourceId: String(params.sourceId ?? "src:jshr-h-pylori-guideline"),
          category: String(params.category ?? "sop-template"),
          title: String(params.title),
          checklistSummary: String(params.checklistSummary ?? ""),
          adherenceFocus: String(params.adherenceFocus ?? "completion"),
          pharmacovigilanceNote: String(params.pharmacovigilanceNote ?? "PHI禁止"),
          citationStatus: String(params.citationStatus ?? "citation-verification-pending"),
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriPharmacySopAsset",
          targetId: assetId,
          summary: `薬剤師SOP資産 '${String(params.title)}' を登録`,
        };
      }

      case "upsert-distribution-plan": {
        const planId = String(params.planId || this.nextId("dist"));
        const domainId = String(params.domainId ?? "domain:pylori-distribution");
        this.tables.PyloriDistributionPlan.unshift({
          planId,
          domainId,
          sourceId: String(params.sourceId ?? "src:who-gastric-cancer-fact"),
          regionCode: String(params.regionCode),
          demandBasis: String(params.demandBasis ?? "unverified"),
          allocationStrategy: String(params.allocationStrategy ?? "propose-only"),
          procurementModel: String(params.procurementModel ?? "direct-first-candidate"),
          stockSchemaRef: String(params.stockSchemaRef ?? ""),
          status: String(params.status ?? "schema-draft-unverified"),
          updatedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriDistributionPlan",
          targetId: planId,
          summary: `配布計画スキーマ '${String(params.regionCode)}' を登録`,
        };
      }

      case "record-personal-journey-step": {
        const stepId = String(params.stepId || this.nextId("step"));
        const guideId = String(params.guideId ?? "guide:pre-visit-and-eradication-flow");
        this.tables.PyloriPersonalJourneyStep.unshift({
          stepId,
          guideId,
          stepCategory: String(params.stepCategory ?? "pre-visit"),
          title: String(params.title),
          checklistNote: String(params.checklistNote ?? "端末内専用チェック項目"),
          completedFlag: Boolean(params.completedFlag ?? false),
          deviceOnlyFlag: true,
          recordedAt: now,
        });
        return {
          domainId: "domain:pylori-awareness",
          targetType: "PyloriPersonalJourneyStep",
          targetId: stepId,
          summary: `端末内チェック項目 ${stepId} をローカル保存`,
          deviceOnlyFlag: true,
        };
      }

      case "clear-personal-journey-steps": {
        const clearedSteps = this.tables.PyloriPersonalJourneyStep.length;
        this.tables.PyloriPersonalJourneyStep = [];
        this.tables.PyloriAuditRecord = this.tables.PyloriAuditRecord.filter(
          (row) =>
            row.targetObjectType !== "PyloriPersonalJourneyStep" && row.deviceOnlyFlag !== true,
        );
        return {
          domainId: "domain:pylori-awareness",
          targetType: "PyloriPersonalJourneyStep",
          targetId: "all-device-steps",
          summary: `端末内チェック項目 (${clearedSteps}件) および端末内監査履歴を一括削除`,
          deviceOnlyFlag: true,
        };
      }

      default: {
        const auditId = String(params.auditId || this.nextId("audit"));
        const domainId = String(params.domainId ?? "domain:pylori-program");
        const targetObjectType = String(params.targetObjectType ?? "PyloriProgramDomain");
        const deviceOnlyFlag =
          Boolean(params.deviceOnlyFlag) || targetObjectType === "PyloriPersonalJourneyStep";
        this.tables.PyloriAuditRecord.unshift({
          auditId,
          domainId,
          actionName: String(params.actionName ?? "record-audit"),
          targetObjectType,
          targetObjectId: String(params.targetObjectId ?? "domain:pylori-program"),
          actorKind: String(params.actorKind ?? "human"),
          actorName: String(params.actorName ?? "owner"),
          operationId: String(params.operationId ?? this.nextId("op")),
          route: String(params.route ?? "local-inprocess"),
          validationResult: "VALID",
          receiptDigestSha256: computeSyntheticReceiptDigest(`${auditId}:${now}`),
          outcome: String(params.outcome ?? "applied"),
          summary: String(params.summary ?? "manual audit record"),
          deviceOnlyFlag,
          recordedAt: now,
        });
        return {
          domainId,
          targetType: "PyloriAuditRecord",
          targetId: auditId,
          summary: String(params.summary ?? "manual audit record"),
          deviceOnlyFlag,
        };
      }
    }
  }

  async handleRequest(
    method: string,
    pathname: string,
    body?: Record<string, unknown>,
  ): Promise<{ status: number; body: unknown }> {
    const segments = pathname.split("/").filter(Boolean);

    if (segments[4] === "fullMetadata" || segments[4] === "ontology") {
      return { status: 200, body: ontologyBundle };
    }

    if (segments[3] && segments[4] === "actionTypes" && segments[5]) {
      const rawAction = segments[5];
      const canonical = ACTION_ALIASES[rawAction] ?? rawAction;
      const targetType = ACTION_TARGET_OBJECT[canonical] ?? "PyloriProgramDomain";
      const isCreate = CREATE_ACTIONS.has(canonical);
      const rawOntology = (
        ontologyBundle as unknown as {
          ontology?: {
            actionTypes?: Record<
              string,
              {
                actionType?: {
                  metadata?: {
                    displayMetadata?: { displayName?: string; description?: string };
                    parameters?: Record<
                      string,
                      {
                        displayMetadata?: { displayName?: string };
                        type?: {
                          type?: string;
                          objectReference?: { objectTypeId?: string };
                          object?: { objectTypeApiName?: string };
                        };
                        required?: boolean;
                      }
                    >;
                  };
                };
              }
            >;
          };
        }
      ).ontology;
      const meta = rawOntology?.actionTypes?.[canonical]?.actionType?.metadata;
      const parameters: Record<string, unknown> = {};
      for (const [paramKey, param] of Object.entries(meta?.parameters ?? {})) {
        const objectTypeRef =
          param.type?.objectReference?.objectTypeId ?? param.type?.object?.objectTypeApiName;
        const isObjectParam =
          param.type?.type === "objectReference" || param.type?.type === "object";
        parameters[paramKey] = {
          displayName: param.displayMetadata?.displayName ?? paramKey,
          description: "",
          required: paramKey === "objectToModifyParameter" ? true : Boolean(param.required),
          dataType: isObjectParam
            ? {
                type: "object",
                objectTypeApiName: objectTypeRef ?? targetType,
                objectApiName: objectTypeRef ?? targetType,
              }
            : { type: param.type?.type ?? "string" },
          typeClasses: [],
        };
      }
      return {
        status: 200,
        body: {
          apiName: canonical,
          displayName: meta?.displayMetadata?.displayName ?? canonical,
          description: meta?.displayMetadata?.description ?? canonical,
          rid: `ri.actions.main.action-type.${canonical}`,
          status: "ACTIVE",
          parameters,
          operations: [
            isCreate
              ? { type: "createObject", objectTypeApiName: targetType }
              : { type: "modifyObject", objectTypeApiName: targetType },
          ],
        },
      };
    }

    if (segments[3] && segments[4] === "objectTypes" && segments[6] === "fullMetadata") {
      const objectType = segments[5] as PyloriObjectTypeName;
      const pk = PK_FIELDS[objectType] ?? "id";
      const titleProp = TITLE_FIELDS[objectType] ?? pk;
      const rawOntology = (
        ontologyBundle as unknown as {
          ontology?: {
            objectTypes?: Record<
              string,
              {
                objectType?: {
                  displayMetadata?: { displayName?: string; pluralDisplayName?: string };
                  propertyTypes?: Record<
                    string,
                    {
                      apiName?: string;
                      type?: { type?: string };
                      displayMetadata?: { displayName?: string };
                    }
                  >;
                };
              }
            >;
          };
        }
      ).ontology;
      const ot = rawOntology?.objectTypes?.[objectType]?.objectType;
      const properties: Record<string, unknown> = {};
      for (const [propKey, prop] of Object.entries(ot?.propertyTypes ?? {})) {
        const apiName = prop.apiName ?? propKey;
        properties[apiName] = {
          displayName: prop.displayMetadata?.displayName ?? apiName,
          dataType: { type: prop.type?.type ?? "string" },
        };
      }
      if (!properties[pk]) {
        properties[pk] = { displayName: pk, dataType: { type: "string" } };
      }
      return {
        status: 200,
        body: {
          objectType: {
            apiName: objectType,
            displayName: ot?.displayMetadata?.displayName ?? objectType,
            pluralDisplayName: ot?.displayMetadata?.pluralDisplayName ?? `${objectType}s`,
            primaryKey: pk,
            titleProperty: titleProp,
            rid: `ri.ontology.main.object-type.${objectType}`,
            status: "ACTIVE",
            visibility: "NORMAL",
            icon: { type: "blueprint", color: "#0f6b4b", name: "shield" },
            properties,
          },
          linkTypes: [],
          implementsInterfaces: [],
          implementsInterfaces2: {},
          sharedPropertyTypeMapping: {},
        },
      };
    }

    if (segments[4] === "objects" && segments[5]) {
      const objectType = segments[5] as PyloriObjectTypeName;
      if (segments[6] && method === "GET") {
        const row = this.findByPk(objectType, decodeURIComponent(segments[6]));
        if (!row) {
          return { status: 404, body: { errorCode: "OBJECT_NOT_FOUND", message: segments[6] } };
        }
        return { status: 200, body: hydrateRow(objectType, row) };
      }
      const where = body?.where as WhereClause | undefined;
      const rows = (this.tables[objectType] ?? [])
        .filter((row) => matchesWhere(row, where))
        .map((row) => hydrateRow(objectType, row));
      return { status: 200, body: { data: rows } };
    }

    if (segments[4] === "objectSets" && segments[5] === "loadObjects") {
      const objectSet = (body?.objectSet ?? {}) as {
        objectType?: PyloriObjectTypeName;
        objectSet?: { objectType?: PyloriObjectTypeName };
        where?: WhereClause;
      };
      const objectType = (objectSet.objectType ??
        objectSet.objectSet?.objectType) as PyloriObjectTypeName;
      const rows = (this.tables[objectType] ?? [])
        .filter((row) => matchesWhere(row, objectSet.where))
        .map((row) => hydrateRow(objectType, row));
      return { status: 200, body: { data: rows } };
    }

    if (segments[4] === "objectSets" && segments[5] === "aggregate") {
      const objectSet = (body?.objectSet ?? {}) as {
        objectType?: PyloriObjectTypeName;
        where?: WhereClause;
      };
      const rows = (this.tables[objectSet.objectType as PyloriObjectTypeName] ?? []).filter(
        (row) => matchesWhere(row, objectSet.where),
      );
      return {
        status: 200,
        body: {
          excludedItems: 0,
          accuracy: "ACCURATE",
          data: [{ group: {}, metrics: [{ name: "count", value: rows.length }] }],
        },
      };
    }

    if (method === "POST" && segments[4] === "actions" && segments[6] === "apply") {
      const rawAction = segments[5];
      const canonical = ACTION_ALIASES[rawAction] ?? rawAction;
      const mode = String(
        (body?.options as { mode?: string } | undefined)?.mode ?? "VALIDATE_AND_EXECUTE",
      );
      const params = (body?.parameters ?? {}) as Record<string, unknown>;

      const validation = this.validateAction(canonical, params);
      if (!validation.valid) {
        return {
          status: 200,
          body: {
            validation: {
              result: "INVALID",
              submissionCriteria: [
                { configuredFailureMessage: validation.reason, result: "INVALID" },
              ],
              parameters: {},
            },
          },
        };
      }

      if (mode === "VALIDATE_ONLY") {
        return {
          status: 200,
          body: {
            validation: {
              result: "VALID",
              submissionCriteria: [],
              parameters: {},
            },
          },
        };
      }

      const applied = this.applyMutation(canonical, params);
      if (canonical !== "record-audit") {
        const opId = String(params.operationId ?? this.nextId("op"));
        const recordedAt = new Date().toISOString();
        this.tables.PyloriAuditRecord.unshift({
          auditId: this.nextId("audit"),
          domainId: applied.domainId,
          actionName: canonical,
          targetObjectType: applied.targetType,
          targetObjectId: applied.targetId,
          actorKind: String(params.actorKind ?? "human"),
          actorName: String(params.actorName ?? "owner"),
          operationId: opId,
          route: "local-inprocess",
          validationResult: "VALID",
          receiptDigestSha256: computeSyntheticReceiptDigest(
            `${canonical}:${applied.targetId}:${opId}:${recordedAt}`,
          ),
          outcome: "applied",
          summary: applied.summary,
          deviceOnlyFlag:
            applied.deviceOnlyFlag ?? applied.targetType === "PyloriPersonalJourneyStep",
          recordedAt,
        });
      }
      this.emitChange();

      return {
        status: 200,
        body: {
          validation: {
            result: "VALID",
            submissionCriteria: [],
            parameters: {},
          },
        },
      };
    }

    return { status: 200, body: { data: [] } };
  }

  createFetch(): typeof fetch {
    return async (input, init) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const url = new URL(urlStr, "http://127.0.0.1:8788");
      const method = (init?.method ?? "GET").toUpperCase();
      const parsedBody =
        typeof init?.body === "string" && init.body.trim().length > 0
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined;

      const result = await this.handleRequest(method, url.pathname, parsedBody);
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { "Content-Type": "application/json" },
      });
    };
  }
}
