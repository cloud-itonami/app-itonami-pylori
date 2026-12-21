import {
  defineCreateObjectAction,
  defineLink,
  defineModifyObjectAction,
  defineObject,
} from "@osdk/maker";

const string = { type: "string" } as const;
const integer = { type: "integer" } as const;
const boolean = { type: "boolean" } as const;
const timestamp = { type: "timestamp" } as const;

export const pyloriProgramDomain = defineObject({
  apiName: "PyloriProgramDomain",
  displayName: "Pylori Program Domain",
  pluralDisplayName: "Pylori Program Domains",
  primaryKeyPropertyApiName: "domainId",
  titlePropertyApiName: "profileName",
  properties: {
    domainId: string,
    profileName: string,
    domainJa: string,
    cadence: string,
    catalogPath: string,
    evidenceScript: string,
    sourceCount: integer,
    catalogEntryCount: integer,
    boundaryPolicy: string,
    status: string,
    updatedAt: timestamp,
  },
});

export const pyloriEvidenceSource = defineObject({
  apiName: "PyloriEvidenceSource",
  displayName: "Pylori Evidence Source",
  pluralDisplayName: "Pylori Evidence Sources",
  primaryKeyPropertyApiName: "sourceId",
  titlePropertyApiName: "title",
  properties: {
    sourceId: string,
    domainId: string,
    sourceKey: string,
    title: string,
    publisher: string,
    publicationYear: integer,
    officialUrl: string,
    quoteExcerpt: string,
    retrievedDate: string,
    verificationStatus: string,
    updatedAt: timestamp,
  },
});

export const pyloriAwarenessGuide = defineObject({
  apiName: "PyloriAwarenessGuide",
  displayName: "Pylori Awareness Guide",
  pluralDisplayName: "Pylori Awareness Guides",
  primaryKeyPropertyApiName: "guideId",
  titlePropertyApiName: "title",
  properties: {
    guideId: string,
    domainId: string,
    sourceId: string,
    slug: string,
    title: string,
    targetAudience: string,
    summaryText: string,
    disclaimerText: string,
    legalGateStatus: string,
    legalReviewerNote: string,
    status: string,
    updatedAt: timestamp,
  },
});

export const pyloriAozoraDraft = defineObject({
  apiName: "PyloriAozoraDraft",
  displayName: "Pylori Aozora Draft",
  pluralDisplayName: "Pylori Aozora Drafts",
  primaryKeyPropertyApiName: "draftId",
  titlePropertyApiName: "channel",
  properties: {
    draftId: string,
    domainId: string,
    guideId: string,
    sourceId: string,
    channel: string,
    postBody: string,
    citationSummary: string,
    sourceVerified: boolean,
    legalGateStatus: string,
    ownerApprovalStatus: string,
    status: string,
    publishedRef: string,
    updatedAt: timestamp,
  },
});

export const pyloriDiagnosticMethod = defineObject({
  apiName: "PyloriDiagnosticMethod",
  displayName: "Pylori Diagnostic Method",
  pluralDisplayName: "Pylori Diagnostic Methods",
  primaryKeyPropertyApiName: "methodId",
  titlePropertyApiName: "displayName",
  properties: {
    methodId: string,
    domainId: string,
    sourceId: string,
    code: string,
    displayName: string,
    specimenType: string,
    invasiveness: string,
    ppiWashoutNote: string,
    usePhase: string,
    citationStatus: string,
    updatedAt: timestamp,
  },
});

export const pyloriEradicationRegimen = defineObject({
  apiName: "PyloriEradicationRegimen",
  displayName: "Pylori Eradication Regimen",
  pluralDisplayName: "Pylori Eradication Regimens",
  primaryKeyPropertyApiName: "regimenId",
  titlePropertyApiName: "regimenClass",
  properties: {
    regimenId: string,
    domainId: string,
    sourceId: string,
    regimenClass: string,
    regionContext: string,
    componentSummary: string,
    durationDays: integer,
    resistanceNote: string,
    prescriptiveBoundary: string,
    citationStatus: string,
    updatedAt: timestamp,
  },
});

export const pyloriPharmacySopAsset = defineObject({
  apiName: "PyloriPharmacySopAsset",
  displayName: "Pylori Pharmacy SOP Asset",
  pluralDisplayName: "Pylori Pharmacy SOP Assets",
  primaryKeyPropertyApiName: "assetId",
  titlePropertyApiName: "title",
  properties: {
    assetId: string,
    domainId: string,
    sourceId: string,
    category: string,
    title: string,
    checklistSummary: string,
    adherenceFocus: string,
    pharmacovigilanceNote: string,
    citationStatus: string,
    updatedAt: timestamp,
  },
});

export const pyloriDistributionPlan = defineObject({
  apiName: "PyloriDistributionPlan",
  displayName: "Pylori Distribution Plan",
  pluralDisplayName: "Pylori Distribution Plans",
  primaryKeyPropertyApiName: "planId",
  titlePropertyApiName: "regionCode",
  properties: {
    planId: string,
    domainId: string,
    sourceId: string,
    regionCode: string,
    demandBasis: string,
    allocationStrategy: string,
    procurementModel: string,
    stockSchemaRef: string,
    status: string,
    updatedAt: timestamp,
  },
});

export const pyloriPersonalJourneyStep = defineObject({
  apiName: "PyloriPersonalJourneyStep",
  displayName: "Pylori Personal Journey Step",
  pluralDisplayName: "Pylori Personal Journey Steps",
  primaryKeyPropertyApiName: "stepId",
  titlePropertyApiName: "title",
  properties: {
    stepId: string,
    guideId: string,
    stepCategory: string,
    title: string,
    checklistNote: string,
    completedFlag: boolean,
    deviceOnlyFlag: boolean,
    recordedAt: timestamp,
  },
});

export const pyloriAuditRecord = defineObject({
  apiName: "PyloriAuditRecord",
  displayName: "Pylori Audit Record",
  pluralDisplayName: "Pylori Audit Records",
  primaryKeyPropertyApiName: "auditId",
  titlePropertyApiName: "summary",
  properties: {
    auditId: string,
    domainId: string,
    actionName: string,
    targetObjectType: string,
    targetObjectId: string,
    actorKind: string,
    actorName: string,
    operationId: string,
    route: string,
    validationResult: string,
    receiptDigestSha256: string,
    outcome: string,
    summary: string,
    deviceOnlyFlag: boolean,
    recordedAt: timestamp,
  },
});

function link(
  apiName: string,
  one: ReturnType<typeof defineObject>,
  list: string,
  many: ReturnType<typeof defineObject>,
  single: string,
  foreignKey: string,
) {
  return defineLink({
    apiName,
    one: { object: one, metadata: { apiName: list } },
    toMany: { object: many, metadata: { apiName: single } },
    manyForeignKeyProperty: foreignKey,
  });
}

export const domainSourcesLink = link("pylori-domain-sources", pyloriProgramDomain, "sources", pyloriEvidenceSource, "domain", "domainId");
export const domainGuidesLink = link("pylori-domain-guides", pyloriProgramDomain, "awarenessGuides", pyloriAwarenessGuide, "domain", "domainId");
export const domainDiagnosticsLink = link("pylori-domain-diagnostics", pyloriProgramDomain, "diagnostics", pyloriDiagnosticMethod, "domain", "domainId");
export const domainRegimensLink = link("pylori-domain-regimens", pyloriProgramDomain, "regimens", pyloriEradicationRegimen, "domain", "domainId");
export const domainPharmacyAssetsLink = link("pylori-domain-pharmacy-assets", pyloriProgramDomain, "pharmacyAssets", pyloriPharmacySopAsset, "domain", "domainId");
export const domainDistributionPlansLink = link("pylori-domain-distribution-plans", pyloriProgramDomain, "distributionPlans", pyloriDistributionPlan, "domain", "domainId");
export const domainAuditsLink = link("pylori-domain-audits", pyloriProgramDomain, "auditRecords", pyloriAuditRecord, "domain", "domainId");
export const sourceGuidesLink = link("pylori-source-guides", pyloriEvidenceSource, "awarenessGuides", pyloriAwarenessGuide, "source", "sourceId");
export const guideAozoraDraftsLink = link("pylori-guide-aozora-drafts", pyloriAwarenessGuide, "aozoraDrafts", pyloriAozoraDraft, "guide", "guideId");
export const sourceAozoraDraftsLink = link("pylori-source-aozora-drafts", pyloriEvidenceSource, "aozoraDrafts", pyloriAozoraDraft, "source", "sourceId");
export const guideJourneyStepsLink = link("pylori-guide-journey-steps", pyloriAwarenessGuide, "journeySteps", pyloriPersonalJourneyStep, "guide", "guideId");

export const registerEvidenceSourceAction = defineCreateObjectAction({
  objectType: pyloriEvidenceSource,
  apiName: "register-evidence-source",
  displayName: "Register Evidence Source",
  description: "Register a public primary guideline or health authority source entry (starts unverified until official URL and quote are recorded).",
  primaryKeyOption: "userInput",
});

export const verifyEvidenceSourceAction = defineModifyObjectAction({
  objectType: pyloriEvidenceSource,
  apiName: "verify-evidence-source",
  displayName: "Verify Evidence Source",
  description: "Record verified official URL, verbatim quote excerpt, and retrieved date on an evidence source.",
});

export const createAwarenessGuideAction = defineCreateObjectAction({
  objectType: pyloriAwarenessGuide,
  apiName: "create-awareness-guide",
  displayName: "Create Awareness Guide",
  description: "Create a general public-health literacy guide draft with mandatory non-medical disclaimer (legal-pending until Legal review).",
  primaryKeyOption: "userInput",
});

export const updateAwarenessGuideLegalStatusAction = defineModifyObjectAction({
  objectType: pyloriAwarenessGuide,
  apiName: "update-awareness-guide-legal-status",
  displayName: "Update Awareness Guide Legal Status",
  description: "Record Legal medical-advertising / Medical Practitioners Act review status on an awareness guide.",
});

export const draftAozoraPostAction = defineCreateObjectAction({
  objectType: pyloriAozoraDraft,
  apiName: "draft-aozora-post",
  displayName: "Draft Aozora Post",
  description: "Draft an aozora.app-only awareness post with non-medical disclaimer; starts gated behind Legal and owner approval.",
  primaryKeyOption: "userInput",
});

export const setAozoraPostApprovalAction = defineModifyObjectAction({
  objectType: pyloriAozoraDraft,
  apiName: "set-aozora-post-approval",
  displayName: "Set Aozora Post Approval",
  description: "Update Legal and owner approval gates on an aozora.app draft; approved-ready requires verified citation plus both gates.",
});

export const upsertDiagnosticMethodAction = defineCreateObjectAction({
  objectType: pyloriDiagnosticMethod,
  apiName: "upsert-diagnostic-method",
  displayName: "Upsert Diagnostic Method",
  description: "Record a non-diagnostic reference entry in the H. pylori diagnostics catalog (UBT, stool antigen, serology, RUT, culture/AST, molecular).",
  primaryKeyOption: "userInput",
});

export const upsertEradicationRegimenAction = defineCreateObjectAction({
  objectType: pyloriEradicationRegimen,
  apiName: "upsert-eradication-regimen",
  displayName: "Upsert Eradication Regimen",
  description: "Record a non-prescriptive H. pylori regimen catalog entry linked to a guideline source.",
  primaryKeyOption: "userInput",
});

export const upsertPharmacySopAssetAction = defineCreateObjectAction({
  objectType: pyloriPharmacySopAsset,
  apiName: "upsert-pharmacy-sop-asset",
  displayName: "Upsert Pharmacy SOP Asset",
  description: "Record a pharmacist dispensing SOP template, adherence checklist, or pharmacovigilance schema (no dispensing execution or PHI).",
  primaryKeyOption: "userInput",
});

export const upsertDistributionPlanAction = defineCreateObjectAction({
  objectType: pyloriDistributionPlan,
  apiName: "upsert-distribution-plan",
  displayName: "Upsert Distribution Plan",
  description: "Record a propose-only regional demand estimate, allocation schema, or direct-first procurement candidate.",
  primaryKeyOption: "userInput",
});

export const recordPersonalJourneyStepAction = defineCreateObjectAction({
  objectType: pyloriPersonalJourneyStep,
  apiName: "record-personal-journey-step",
  displayName: "Record Personal Journey Step",
  description: "Record an on-device-only personal literacy checklist step (PHI forbidden; remote loopback egress blocked).",
  primaryKeyOption: "userInput",
});

export const recordAuditAction = defineCreateObjectAction({
  objectType: pyloriAuditRecord,
  apiName: "record-audit",
  displayName: "Record Audit",
  description: "Append an immutable human or AI-agent safety and governance audit record.",
  primaryKeyOption: "userInput",
});

export const clearPersonalJourneyStepsAction = defineCreateObjectAction({
  objectType: pyloriAuditRecord,
  apiName: "clear-personal-journey-steps",
  displayName: "Clear Personal Journey Steps",
  description: "Delete all on-device PyloriPersonalJourneyStep entries and journey-derived local audit records (device-only action).",
  primaryKeyOption: "userInput",
});
