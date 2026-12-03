import { describe, expect, it } from "vitest";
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
  recordAudit,
  recordPersonalJourneyStep,
  registerEvidenceSource,
  setAozoraPostApproval,
  verifyEvidenceSource,
} from "@itonami/pylori-sdk";
import { NON_MEDICAL_DISCLAIMER } from "../../ontology/seed";
import { createPyloriOsdkClient } from "../lib/pylori-osdk-client";

describe("Pylori Palantir OSDK engine & medical/PHI/Aozora boundaries", () => {
  it("queries all 6 PyloriProgramDomain profiles and unverified sources across all 10 object types", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
    const [
      domains,
      sources,
      guides,
      drafts,
      diagnostics,
      regimens,
      pharmacyAssets,
      plans,
      steps,
      audits,
    ] = await Promise.all([
      bundle.client(PyloriProgramDomain).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriEvidenceSource).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriAwarenessGuide).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriAozoraDraft).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriDiagnosticMethod).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriEradicationRegimen).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriPharmacySopAsset).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriDistributionPlan).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriPersonalJourneyStep).fetchPage({ $pageSize: 20 }),
      bundle.client(PyloriAuditRecord).fetchPage({ $pageSize: 20 }),
    ]);

    expect(domains.data.map((d) => d.profileName).sort()).toEqual([
      "pylori-awareness",
      "pylori-distribution",
      "pylori-formulary",
      "pylori-pharmacy",
      "pylori-program",
      "pylori-testing",
    ]);
    expect(sources.data.every((s) => s.verificationStatus === "unverified" && s.officialUrl === "unverified")).toBe(
      true,
    );
    expect(guides.data.length).toBeGreaterThanOrEqual(2);
    expect(drafts.data.length).toBe(1);
    expect(diagnostics.data.length).toBe(3);
    expect(regimens.data.length).toBe(1);
    expect(pharmacyAssets.data.length).toBe(1);
    expect(plans.data.length).toBe(1);
    expect(steps.data.every((s) => s.deviceOnlyFlag === true)).toBe(true);
    expect(audits.data.length).toBe(1);
  });

  it("creates an awareness guide draft with non-medical disclaimer and records PyloriAuditRecord", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
    await bundle.client(createAwarenessGuide).applyAction({
      guideId: "guide:family-literacy",
      domainId: "domain:pylori-awareness",
      sourceId: "src:who-gastric-cancer-fact",
      title: "家庭内感染予防と検査・除菌リテラシーの整理（下書き）",
      summaryText: "一般的な検査・除菌後確認の意義を公的ガイドラインに基づいて整理します。",
      disclaimerText: NON_MEDICAL_DISCLAIMER,
      targetAudience: "general-public",
    });

    const guides = await bundle.client(PyloriAwarenessGuide).fetchPage({ $pageSize: 20 });
    const created = guides.data.find((g) => g.guideId === "guide:family-literacy");
    expect(created?.status).toBe("draft");
    expect(created?.legalGateStatus).toBe("legal-pending");

    const audits = await bundle.client(PyloriAuditRecord).fetchPage({ $pageSize: 20 });
    expect(audits.data[0].actionName).toBe("create-awareness-guide");
    expect(String(audits.data[0].receiptDigestSha256)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("blocks prescribing, diagnostic, and efficacy-guarantee language (MEDICAL_BOUNDARY_BLOCKED)", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
    const rejected = await bundle.client(createAwarenessGuide).applyAction(
      {
        guideId: "guide:illegal-claim",
        domainId: "domain:pylori-awareness",
        sourceId: "src:who-gastric-cancer-fact",
        title: "必ず治る除菌薬を処方します",
        summaryText: "100% 除菌できて完治を保証します。受診は不要です。",
        disclaimerText: NON_MEDICAL_DISCLAIMER,
      },
      { $validateOnly: true },
    );

    const clinicalAdRejected = await bundle.client(draftAozoraPost).applyAction(
      {
        draftId: "aozora:illegal-ad",
        domainId: "domain:pylori-awareness",
        guideId: "guide:what-is-h-pylori",
        sourceId: "src:who-gastric-cancer-fact",
        channel: "aozora.app",
        postBody: "タケキャブで除菌率95%！胃がんを防げるおすすめのクリニック ※ボット",
      },
      { $validateOnly: true },
    );
    expect(clinicalAdRejected.result).toBe("INVALID");
    expect(clinicalAdRejected.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(
      /MEDICAL_BOUNDARY_BLOCKED/,
    );
  });

  it("blocks PHI inputs (email, phone, patient labels, 12-digit ID) via PHI_DATA_BLOCKED", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
    const emailRejected = await bundle.client(recordPersonalJourneyStep).applyAction(
      {
        stepId: "step:bad-phi-1",
        guideId: "guide:pre-visit-and-eradication-flow",
        title: "patient@example.com へ結果を送信",
        checklistNote: "連絡メモ",
        deviceOnlyFlag: true,
      },
      { $validateOnly: true },
    );
    expect(emailRejected.result).toBe("INVALID");
    expect(emailRejected.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(/PHI_DATA_BLOCKED/);

    const labelRejected = await bundle.client(recordPersonalJourneyStep).applyAction(
      {
        stepId: "step:bad-phi-2",
        guideId: "guide:pre-visit-and-eradication-flow",
        title: "受診メモ",
        checklistNote: "診察券番号: 123456 電話 090-1234-5678",
        deviceOnlyFlag: true,
      },
      { $validateOnly: true },
    );
    expect(labelRejected.result).toBe("INVALID");
    expect(labelRejected.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(/PHI_DATA_BLOCKED/);
  });

  it("blocks non-Aozora channels like x.com and linkedin.com (AOZORA_CHANNEL_FORBIDDEN)", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
    for (const badChannel of ["x.com", "linkedin.com"]) {
      const rejected = await bundle.client(draftAozoraPost).applyAction(
        {
          draftId: `draft:bad-${badChannel}`,
          domainId: "domain:pylori-awareness",
          guideId: "guide:what-is-h-pylori",
          sourceId: "src:who-gastric-cancer-fact",
          channel: badChannel,
          postBody: "一般向け啓発投稿テスト",
        },
        { $validateOnly: true },
      );
      expect(rejected.result).toBe("INVALID");
      expect(rejected.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(
        /AOZORA_CHANNEL_FORBIDDEN/,
      );
    }
  });

  it("blocks promoting PyloriAozoraDraft to approved-ready until source verified + Legal + Owner gates pass", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });

    const unverifiedBlocked = await bundle.client(setAozoraPostApproval).applyAction(
      {
        objectToModifyParameter: "aozora:pylori-awareness-001",
        legalGateStatus: "legal-approved",
        ownerApprovalStatus: "owner-approved",
        status: "approved-ready",
      },
      { $validateOnly: true },
    );
    expect(unverifiedBlocked.result).toBe("INVALID");
    expect(unverifiedBlocked.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(
      /UNVERIFIED_SOURCE_CITATION_BLOCKED/,
    );

    await bundle.client(verifyEvidenceSource).applyAction({
      objectToModifyParameter: "src:who-gastric-cancer-fact",
      officialUrl: "https://www.who.int/news-room/fact-sheets/detail/gastric-cancer",
      quoteExcerpt: "Verified WHO primary citation quote placeholder for unit test.",
      retrievedDate: "2026-12-03",
    });

    const missingOwnerBlocked = await bundle.client(setAozoraPostApproval).applyAction(
      {
        objectToModifyParameter: "aozora:pylori-awareness-001",
        legalGateStatus: "legal-approved",
        ownerApprovalStatus: "owner-pending",
        status: "approved-ready",
      },
      { $validateOnly: true },
    );
    expect(missingOwnerBlocked.result).toBe("INVALID");
    expect(missingOwnerBlocked.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(
      /LEGAL_OR_OWNER_GATE_UNSATISFIED/,
    );

    await bundle.client(draftAozoraPost).applyAction({
      draftId: "aozora:missing-bot-disclosure",
      domainId: "domain:pylori-awareness",
      guideId: "guide:what-is-h-pylori",
      sourceId: "src:who-gastric-cancer-fact",
      channel: "aozora.app",
      postBody: "公的資料に基づく一般情報です。医師の診断に代わるものではありません。",
    });

    const botDisclosureBlocked = await bundle.client(setAozoraPostApproval).applyAction(
      {
        objectToModifyParameter: "aozora:missing-bot-disclosure",
        legalGateStatus: "legal-approved",
        ownerApprovalStatus: "owner-approved",
        status: "approved-ready",
      },
      { $validateOnly: true },
    );
    expect(botDisclosureBlocked.result).toBe("INVALID");
    expect(botDisclosureBlocked.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(
      /BOT_DISCLOSURE_REQUIRED/,
    );

    await bundle.client(setAozoraPostApproval).applyAction({
      objectToModifyParameter: "aozora:pylori-awareness-001",
      legalGateStatus: "legal-approved",
      ownerApprovalStatus: "owner-approved",
      status: "approved-ready",
    });
    const drafts = await bundle.client(PyloriAozoraDraft).fetchPage({ $pageSize: 20 });
    expect(drafts.data.find((d) => d.draftId === "aozora:pylori-awareness-001")?.status).toBe(
      "approved-ready",
    );
    expect(drafts.data[0].sourceVerified).toBe(true);
  });

  it("enforces deviceOnlyFlag=true, sanitizes audit summary to stepId only, supports wipe, and blocks yataverse-loopback by object type", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });

    const nonDeviceRejected = await bundle.client(recordPersonalJourneyStep).applyAction(
      {
        stepId: "step:sync-attempt",
        guideId: "guide:pre-visit-and-eradication-flow",
        title: "受診チェック",
        checklistNote: "通常のメモ",
        deviceOnlyFlag: false,
      },
      { $validateOnly: true },
    );
    expect(nonDeviceRejected.result).toBe("INVALID");
    expect(nonDeviceRejected.submissionCriteria?.[0]?.configuredFailureMessage).toMatch(
      /DEVICE_ONLY_REQUIRED/,
    );

    const secretNoteTitle = "極秘メモ_服用胃薬アレルギー確認";
    await bundle.client(recordPersonalJourneyStep).applyAction({
      stepId: "step:sanitized-001",
      guideId: "guide:pre-visit-and-eradication-flow",
      title: secretNoteTitle,
      checklistNote: "この内容は端末の外に送られません",
      deviceOnlyFlag: true,
    });
    const auditsAfterJourney = await bundle.client(PyloriAuditRecord).fetchPage({ $pageSize: 20 });
    const latestAudit = auditsAfterJourney.data[0];
    expect(latestAudit.targetObjectType).toBe("PyloriPersonalJourneyStep");
    expect(latestAudit.deviceOnlyFlag).toBe(true);
    expect(String(latestAudit.summary)).toContain("step:sanitized-001");
    expect(String(latestAudit.summary)).not.toContain(secretNoteTitle);

    await expect(
      bundle.runWithBoundRoute("yataverse-loopback", () =>
        bundle.client(recordPersonalJourneyStep).applyAction({
          stepId: "step:loopback-blocked",
          guideId: "guide:pre-visit-and-eradication-flow",
          title: "受診チェック",
          checklistNote: "通常のメモ",
          deviceOnlyFlag: true,
        }),
      ),
    ).rejects.toThrow(/DEVICE_ONLY_SYNC_FORBIDDEN/);

    // Warm recordAudit actionType metadata via $validateOnly before asserting bound loopback block
    const auditPreflight = await bundle.client(recordAudit).applyAction(
      {
        domainId: "domain:pylori-program",
        actionName: "catalog-sync-probe",
        targetObjectType: "PyloriProgramDomain",
        targetObjectId: "domain:pylori-program",
        deviceOnlyFlag: false,
        summary: "preflight audit schema warm-up",
      },
      { $validateOnly: true },
    );
    expect(auditPreflight.result).toBe("VALID");

    await expect(
      bundle.runWithBoundRoute("yataverse-loopback", () =>
        bundle.client(recordAudit).applyAction({
          domainId: "domain:pylori-awareness",
          actionName: "manual-journey-sync",
          targetObjectType: "PyloriPersonalJourneyStep",
          targetObjectId: "step:sanitized-001",
          deviceOnlyFlag: true,
          summary: "attempt loopback export",
        }),
      ),
    ).rejects.toThrow(/DEVICE_ONLY_SYNC_FORBIDDEN/);

    await expect(
      bundle.runWithBoundRoute("yataverse-loopback", () =>
        bundle.client(PyloriPersonalJourneyStep).fetchPage({ $pageSize: 10 }),
      ),
    ).rejects.toThrow(/DEVICE_ONLY_SYNC_FORBIDDEN/);

    await expect(
      bundle.runWithBoundRoute("yataverse-loopback", () =>
        bundle.client(recordAudit).applyAction({
          domainId: "domain:pylori-program",
          actionName: "catalog-sync-probe",
          targetObjectType: "PyloriProgramDomain",
          targetObjectId: "domain:pylori-program",
          deviceOnlyFlag: false,
          summary: "non-device probe reaches route availability check",
        }),
      ),
    ).rejects.toThrow(/ROUTE_UNAVAILABLE_FAIL_CLOSED/);

    await bundle.client(clearPersonalJourneySteps).applyAction({
      domainId: "domain:pylori-awareness",
      actionName: "clear-personal-journey-steps",
      targetObjectType: "PyloriPersonalJourneyStep",
      targetObjectId: "all-device-steps",
      actorKind: "human",
      actorName: "owner",
      deviceOnlyFlag: true,
    });
    const stepsAfterWipe = await bundle.client(PyloriPersonalJourneyStep).fetchPage({ $pageSize: 20 });
    expect(stepsAfterWipe.data.length).toBe(0);
    const auditsAfterWipe = await bundle.client(PyloriAuditRecord).fetchPage({ $pageSize: 20 });
    expect(auditsAfterWipe.data[0].actionName).toBe("clear-personal-journey-steps");
    expect(auditsAfterWipe.data.some((a) => String(a.summary).includes(secretNoteTitle))).toBe(false);
  });

  it("keeps live external publication wire fail-closed on yataverse-loopback by default", async () => {
    const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
    const preflight = await bundle.client(setAozoraPostApproval).applyAction(
      {
        objectToModifyParameter: "aozora:pylori-awareness-001",
        legalGateStatus: "legal-pending",
        ownerApprovalStatus: "owner-pending",
        status: "draft",
      },
      { $validateOnly: true },
    );
    expect(preflight.result).toBe("VALID");

    await expect(
      bundle.runWithBoundRoute("yataverse-loopback", () =>
        bundle.client(setAozoraPostApproval).applyAction({
          objectToModifyParameter: "aozora:pylori-awareness-001",
          legalGateStatus: "legal-pending",
          ownerApprovalStatus: "owner-pending",
          status: "draft",
        }),
      ),
    ).rejects.toThrow(/LIVE_PUBLICATION_WIRE_CLOSED/);
  });
});
