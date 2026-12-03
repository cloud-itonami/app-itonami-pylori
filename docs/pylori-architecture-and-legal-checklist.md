# Pylori (`cloud-itonami/app-itonami-pylori`) アーキテクチャ & Legal 確認チェックリスト

- **対象リポジトリ**: `cloud-itonami/app-itonami-pylori`（旧 `cloud-itonami/ao-pylori`、branch `feat/pylori-awareness-osdk-dapp`）
- **専任 bot 提案**: 21mbp ローカル Orca bot `Pylori`（オーナー作成承認待ち）
- **実行プロファイル**: `restricted-wasm-v1`（`KOTOBA-159` 準拠、`app-descriptor.json`）
- **Ontology RID**: `ri.ontology.yataverse.ontology.pylori`（10 Object Types / 11 Link Types / 13 Actions、Palantir `osdk-ts` v2.96.0 + Tauri v3 `3.0.0-alpha.6`）

---

## 1. 6 Bot Profile 構成（`hermes/profiles/pylori-*`）

| Profile | 領域 | 周期 | 主な成果物 | 境界 |
|---|---|---|---|---|
| `pylori-program` | 統括 | 日次 (`20 7 * * *`) | `program-state.edn` | read-only 横断、1 tick 1 gap finding |
| `pylori-awareness` | **啓蒙・リテラシー支援（新規）** | 週次 金 (`10 8 * * 5`) | `awareness-catalog.edn` / Aozora 草稿 | 医療広告・医師法・薬機法・Legal/オーナー二段階承認・Aozora.app 限定 |
| `pylori-formulary` | 製剤 | 週次 月 (`10 8 * * 1`) | `formulary-catalog.edn` | 処方・調剤・製造禁止 |
| `pylori-pharmacy` | 薬剤師管理 | 週次 火 (`10 8 * * 2`) | `pharmacy-catalog.edn` | 調剤・患者 PHI 禁止 |
| `pylori-distribution` | 配布計画 | 週次 水 (`10 8 * * 3`) | `distribution-catalog.edn` | 購入・発注・発送禁止 |
| `pylori-testing` | 検査 | 週次 木 (`10 8 * * 4`) | `testing-catalog.edn` | 診断・検査指示禁止 |

すべての profile で `:url :unverified` の出典引用を禁じ、検証済み一次資料（URL・quote・retrieved 日付）のみを有効とする。

---

## 2. Palantir OSDK スキーマ（`ontology/ontology.mts`）

- **10 Object Types**:
  `PyloriProgramDomain`, `PyloriEvidenceSource`, `PyloriAwarenessGuide`, `PyloriAozoraDraft`, `PyloriDiagnosticMethod`, `PyloriEradicationRegimen`, `PyloriPharmacySopAsset`, `PyloriDistributionPlan`, `PyloriPersonalJourneyStep`, `PyloriAuditRecord`
- **11 Link Types**:
  `pylori-domain-sources`, `pylori-domain-guides`, `pylori-domain-diagnostics`, `pylori-domain-regimens`, `pylori-domain-pharmacy-assets`, `pylori-domain-distribution-plans`, `pylori-domain-audits`, `pylori-source-guides`, `pylori-guide-aozora-drafts`, `pylori-source-aozora-drafts`, `pylori-guide-journey-steps`
- **13 Actions**:
  `register-evidence-source`, `verify-evidence-source`, `create-awareness-guide`, `update-awareness-guide-legal-status`, `draft-aozora-post`, `set-aozora-post-approval`, `upsert-diagnostic-method`, `upsert-eradication-regimen`, `upsert-pharmacy-sop-asset`, `upsert-distribution-plan`, `record-personal-journey-step`, `clear-personal-journey-steps`, `record-audit`

---

## 3. 安全境界とフェイルクローズ制御

1. **非医療行為・薬機法/医療広告ガード（TS + Rust `gate.rs` 二重強制）**: 処方・診断・個別用量指示・効能保証・受診妨害に加え、特定製剤ブランド名・特定医療機関の宣伝/推奨・「除菌率XX%」「胃がんを防げる」等の予防断定を同一ルールで `MEDICAL_BOUNDARY_BLOCKED` として拒否。
2. **PHI 端末内完結 & 対象型ベース遮断**: メールアドレス・電話番号・12桁個人番号・患者識別ラベルを `PHI_DATA_BLOCKED` で拒否。`record-personal-journey-step` の監査 `summary` には入力本文を出さず `stepId` のみを記録し、`PyloriPersonalJourneyStep` または `deviceOnlyFlag=true`（journey 由来の `PyloriAuditRecord` を含む）を対象型単位で `yataverse-loopback` への書込み・読出しから `DEVICE_ONLY_SYNC_FORBIDDEN` で遮断。さらに UI から `clear-personal-journey-steps` で端末内データを一括削除可能。
3. **Aozora.app 限定＆三段階ゲート**: `channel !== "aozora.app"` は `AOZORA_CHANNEL_FORBIDDEN` で拒否。`approved-ready` への昇格は `sourceVerified=true` + `legalGateStatus=legal-approved` + `ownerApprovalStatus=owner-approved` + ボット投稿明示（`BOT_DISCLOSURE_REQUIRED`、`※ボットが草稿を作成し、運営者が確認した投稿です`）を必須とし、一般利用者画面には `legal-approved` かつ検証済み一次資料に紐づくガイドのみを表示（未承認ドラフト・内部台帳は Store 向け既定ビルドで `VITE_PYLORI_OPERATOR_MODE` 未指定により UI から到達不可・非表示）。外部公開 wire 自体も既定閉鎖（`LIVE_PUBLICATION_WIRE_CLOSED`）。
4. **プライバシーポリシー草案と時点更新**: [`docs/privacy-policy-draft.md`](./privacy-policy-draft.md) に非医療・受診案内・端末内完結・一括削除手段を明記。免責時点定数 `DISCLAIMER_AS_OF`（`ontology/seed.ts`）は一次資料検証・更新時に `sources.edn`・`docs/privacy-policy-draft.md` と同期更新する。Store 公開前の外部残件として、運営者情報（`#152` 確定）、出典 5 件の一次資料 URL/quote 検証、および `Awai OS` / `Itonami` の `restricted-wasm-v1` 契約確定が残る。
5. **`restricted-wasm-v1` 適合**: ネイティブ `<form>`・`window.confirm`・`alert` を使わず、`VALIDATE_ONLY` dry-run → 明示確認ダイアログ → 経路一致確認（`ROUTE_MISMATCH_FAIL_CLOSED`）で実行。

---

## 4. Legal 確認チェックリスト（公開・Store 登録前必須ゲート）

1. **医師法 17 条（医業該当性の回避）**:
   - `PyloriAwarenessGuide`・`PyloriApp` UI 文言・`PyloriPersonalJourneyStep` テンプレートが一般的疾患啓発・受診準備整理に留まり、個別症状トリアージや診断・処方指示に該当しないことの確認。
2. **医療法（医療広告ガイドライン）・薬機法 66〜68 条**:
   - `pylori-awareness` の一般啓蒙ガイドおよび `PyloriAozoraDraft` 草稿が特定医薬品・特定医療機関の誘引・効能保証に当たらないか、必要な表現制約と免責表示の最終確定。
3. **個人情報保護法（要配慮個人情報 / PHI 非送信）**:
   - `app-descriptor.json`（`phiPolicy: device-only-no-egress`）および `yataverse-loopback` 遮断（`DEVICE_ONLY_SYNC_FORBIDDEN`）が要配慮個人情報の外部収集・送信を行わない設計として十分かの確認。
4. **アプリストア規約（Itonami Store / Google Play 医療・健康コンテンツポリシー）**:
   - 常時表示される非医療行為免責バナーおよび一次資料引用ルールが Store 審査基準を満たすこと、および公開開始条件（Legal 承認＋オーナー承認）の確定。
