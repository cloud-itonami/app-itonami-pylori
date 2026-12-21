export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export const NON_MEDICAL_BOUNDARY_MATRIX = [
  {
    area: "啓蒙・一般情報 (pylori-awareness)",
    allowed: "公的ガイドラインに基づく一般的な感染経路・検査種別・受診前チェック項目の整理、Aozora.app 下書き",
    blocked: "個別医療相談・確定診断・特定薬や医療機関の宣伝/推奨・効能保証・Aozora 以外の SNS 投稿",
  },
  {
    area: "検査カタログ (pylori-testing)",
    allowed: "UBT・便中抗原・血清・RUT・培養/AST・分子検査の公開仕様・QC/EQA・test-and-treat 文脈の引用記録",
    blocked: "患者への検査指示・検査結果の医学的判定・診断",
  },
  {
    area: "製剤カタログ (pylori-formulary)",
    allowed: "一次/二次/サルベージ除菌クラス・WHO EML・耐性監視データの一次資料引用カタログ化",
    blocked: "処方設計・個別患者向けの薬剤選択・用量指示・製造",
  },
  {
    area: "薬剤師管理 (pylori-pharmacy)",
    allowed: "調剤 SOP テンプレート・服薬完遂リテラシーチェックリスト・匿名安全性監視スキーマ",
    blocked: "調剤行為・服薬中止指示・患者別指導記録や PHI の外部保存",
  },
  {
    area: "配布計画 (pylori-distribution)",
    allowed: "公開統計に基づく地域別需要推計・配分スキーマ・direct-first 調達候補カタログ (propose-only)",
    blocked: "見積依頼・発注・購入・決済・実物の在庫管理および発送",
  },
  {
    area: "端末内ナビ (PyloriApp Journey)",
    allowed: "端末内限定の受診前メモ・チェック項目整理 (deviceOnlyFlag=true, PHI 非入力)",
    blocked: "氏名/生年月日/連絡先/マイナンバー/診察券番号等の入力、Yataverse や外部への同期",
  },
] as const;

const MEDICAL_BOUNDARY_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(?:あなた(?:に|へ).*処方|処方します|処方箋を発行)/i, label: "処方指示・処方行為" },
  { pattern: /(?:確定診断します|と診断します|診断結果[:：])/i, label: "診断・医学的判定" },
  {
    pattern:
      /(?:必ず治る|100%\s*除菌|完治を保証|絶対効く|確実に予防できる|絶対に防げる|胃がんを防げる|胃がんを予防できる|除菌で胃がんを防げる|胃がん予防アプリ)/i,
    label: "薬機法/医療広告の効能保証・予防断定表現",
  },
  { pattern: /(?:除菌率\s*\d+(?:\.\d+)?\s*[%％])/i, label: "医療広告・効能数値断定 (除菌率%)" },
  { pattern: /(?:受診は不要|病院に行かなくてよい|自己判断で.*中止)/i, label: "受診妨害・服薬中止指示" },
  { pattern: /(?:1日\s*\d+\s*回.*\d+\s*mg|\b\d+\s*mg\s*(?:bid|tid|daily|\/day)\b)/i, label: "個別用量・服用指示" },
  {
    pattern:
      /(?:タケキャブ|ボノサップ|ボノピオン|ランサップ|ランピオン|ラベキュア|ラベファイン|クラリス錠|クラリシッド|サワシリン|パセトシン|フラジール|タケプロン|ネキシウム|パリエット|アモリン|オメプラール|オメプラゾン)/i,
    label: "特定製品名（個別医薬品の商品名・宣伝表現）",
  },
  {
    pattern:
      /(?:おすすめのクリニック|おすすめクリニック|おすすめの病院|おすすめの医療機関|評判の良いクリニック|当院で除菌|名医を紹介|\brecommended clinic\b)/i,
    label: "医療機関の宣伝・推奨表現",
  },
  {
    pattern: /\b(?:we prescribe|i prescribe|diagnose you|guaranteed cure|100%\s*eradication|prevents?\s+gastric\s+cancer)\b/i,
    label: "prescriptive/diagnostic/efficacy claim",
  },
];

const PHI_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, label: "メールアドレス" },
  { pattern: /(?:\+?\d{1,3}[-.\s]?)?(?:0\d{1,4}[-\s]?\d{1,4}[-\s]?\d{3,4})/, label: "電話番号" },
  { pattern: /\b\d{12}\b/, label: "12桁個人番号 (マイナンバー様ID)" },
  { pattern: /(?:患者名|生年月日|診察券番号|保険証番号)\s*(?:[:：=]\s*\S+|\s+\S+)/, label: "患者識別ラベル" },
];

export function validateMedicalBoundary(raw: unknown): ValidationResult {
  const text = String(raw ?? "").trim();
  if (!text) return { valid: true };
  for (const { pattern, label } of MEDICAL_BOUNDARY_PATTERNS) {
    if (pattern.test(text)) {
      return {
        valid: false,
        reason: `MEDICAL_BOUNDARY_BLOCKED: 医療行為・個別指示・効能保証に該当する表現 (${label}) は yakuwari.edn (:blocked) により禁止されています。`,
      };
    }
  }
  return { valid: true };
}

export function validateNoPhi(raw: unknown): ValidationResult {
  const text = String(raw ?? "").trim();
  if (!text) return { valid: true };
  for (const { pattern, label } of PHI_PATTERNS) {
    if (pattern.test(text)) {
      return {
        valid: false,
        reason: `PHI_DATA_BLOCKED: 個人情報・患者識別情報 (${label}) の記録・送信は禁止されています。`,
      };
    }
  }
  return { valid: true };
}

export function validateAozoraChannel(raw: unknown): ValidationResult {
  const channel = String(raw ?? "").trim().toLowerCase();
  if (channel !== "aozora.app") {
    return {
      valid: false,
      reason: `AOZORA_CHANNEL_FORBIDDEN: 発信対象チャネルは 'aozora.app' のみに限定されています (指定: '${String(raw ?? "")}')。`,
    };
  }
  return { valid: true };
}

export function validateAozoraApprovalGate(input: {
  channel: unknown;
  legalGateStatus: unknown;
  ownerApprovalStatus: unknown;
  sourceVerified: unknown;
  nextStatus: unknown;
  postBody?: unknown;
}): ValidationResult {
  const channelCheck = validateAozoraChannel(input.channel);
  if (!channelCheck.valid) return channelCheck;

  if (input.postBody !== undefined) {
    const phiCheck = validateNoPhi(input.postBody);
    if (!phiCheck.valid) return phiCheck;
    const medCheck = validateMedicalBoundary(input.postBody);
    if (!medCheck.valid) return medCheck;
  }

  const nextStatus = String(input.nextStatus ?? "draft").trim();
  if (nextStatus === "approved-ready" || nextStatus === "published") {
    if (input.sourceVerified !== true) {
      return {
        valid: false,
        reason:
          "UNVERIFIED_SOURCE_CITATION_BLOCKED: 一次資料の URL・引用検証 (sourceVerified=true) 完了前に公開承認状態へ進められません。",
      };
    }
    if (
      String(input.legalGateStatus ?? "") !== "legal-approved" ||
      String(input.ownerApprovalStatus ?? "") !== "owner-approved"
    ) {
      return {
        valid: false,
        reason:
          "LEGAL_OR_OWNER_GATE_UNSATISFIED: Aozora.app 公開には Legal 確認 (legal-approved) とオーナー承認 (owner-approved) の両方が必要です。",
      };
    }
    if (input.postBody !== undefined && !/bot|ボット/i.test(String(input.postBody ?? ""))) {
      return {
        valid: false,
        reason:
          "BOT_DISCLOSURE_REQUIRED: Aozora.app 公開承認にはボットによる投稿である旨の明示 (bot / ボット表記) が必須です。",
      };
    }
  }
  return { valid: true };
}

export function validateDeviceOnlyJourney(input: {
  deviceOnlyFlag: unknown;
  title: unknown;
  checklistNote: unknown;
}): ValidationResult {
  if (input.deviceOnlyFlag !== true) {
    return {
      valid: false,
      reason:
        "DEVICE_ONLY_REQUIRED: 個人チェックリストは deviceOnlyFlag=true（端末内完結・外部同期禁止）が必須です。",
    };
  }
  const titleText = String(input.title ?? "").trim();
  if (!titleText) {
    return { valid: false, reason: "チェック項目のタイトルが必須です。" };
  }
  for (const field of [titleText, String(input.checklistNote ?? "")]) {
    const phi = validateNoPhi(field);
    if (!phi.valid) return phi;
    const med = validateMedicalBoundary(field);
    if (!med.valid) return med;
  }
  return { valid: true };
}

export function validateActorKind(raw: unknown): ValidationResult {
  const kind = String(raw ?? "human");
  if (kind !== "human" && kind !== "ai-agent") {
    return { valid: false, reason: `INVALID_ACTOR_KIND: human または ai-agent が必須です (${kind})` };
  }
  return { valid: true };
}

const DEVICE_ONLY_ACTION_NAMES = new Set([
  "record-personal-journey-step",
  "recordPersonalJourneyStep",
  "clear-personal-journey-steps",
  "clearPersonalJourneySteps",
]);

function valueReferencesDeviceOnly(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") {
    return value === "PyloriPersonalJourneyStep" || DEVICE_ONLY_ACTION_NAMES.has(value);
  }
  if (Array.isArray(value)) {
    return value.some(valueReferencesDeviceOnly);
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record.deviceOnlyFlag === true) return true;
    for (const key of ["objectType", "targetObjectType", "objectTypeApiName", "objectTypeId"]) {
      if (record[key] === "PyloriPersonalJourneyStep") return true;
    }
    if (typeof record.actionName === "string" && DEVICE_ONLY_ACTION_NAMES.has(record.actionName)) {
      return true;
    }
    return Object.values(record).some(valueReferencesDeviceOnly);
  }
  return false;
}

export function isDeviceOnlyOsdkRequest(pathname: string, body?: unknown): boolean {
  for (const actionName of DEVICE_ONLY_ACTION_NAMES) {
    if (pathname.includes(actionName)) return true;
  }
  if (pathname.includes("PyloriPersonalJourneyStep")) {
    return true;
  }
  return valueReferencesDeviceOnly(body);
}

export function computeSyntheticReceiptDigest(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const chunk = `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
  return `sha256:${chunk.repeat(4)}`;
}
