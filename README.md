# app-itonami-pylori — ピロリ菌 啓発・受診準備（6 Bot Profile + Tauri v3 / Palantir OSDK Itonami App）

`cloud-itonami/app-itonami-pylori`（旧 `ao-pylori`）は、全世界のピロリ菌（*Helicobacter pylori*）対策に関する公開一次資料整理（啓蒙・検査・製剤・薬剤師管理・配布計画）を扱う **6 つの Hermes/Itonami bot profile**（`hermes/profiles/pylori-*`）と、**Tauri v3 (`3.0.0-alpha.6`) + Palantir OSDK (`osdk-ts` v2.96.0) + `restricted-wasm-v1`** で実装した一般向け啓発・受診準備 Itonami dapp 本体を統合したリポジトリです。

## Family (6 bot profiles)

| profile | domain | cadence | catalog / scope |
|---|---|---|---|
| `pylori-program` | 統括 | daily (`20 7 * * *`) | `program-state.edn` — cross-domain gap coordination |
| `pylori-awareness` | 啓蒙・リテラシー支援 | weekly Fri (`10 8 * * 5`) | `awareness-catalog.edn` — public literacy guides, checklists, Legal/owner-gated `aozora.app` drafts |
| `pylori-formulary` | 製剤 | weekly Mon (`10 8 * * 1`) | `formulary-catalog.edn` — eradication regimens, dosage forms, WHO EML, resistance context |
| `pylori-pharmacy` | 薬剤師管理 | weekly Tue (`10 8 * * 2`) | `pharmacy-catalog.edn` — dispensing SOP templates, adherence & pharmacovigilance schemas |
| `pylori-distribution` | 配布計画 | weekly Wed (`10 8 * * 3`) | `distribution-catalog.edn` — demand estimation, allocation plans, stock schema, direct-first candidates |
| `pylori-testing` | 検査 | weekly Thu (`10 8 * * 4`) | `testing-catalog.edn` — diagnostics catalog (UBT, stool antigen, serology, RUT, culture/AST, molecular), QC |

## Boundary (this is a design invariant)

These bots and the Itonami dapp organise public primary-source knowledge and non-medical plans only. They **do not** prescribe, dispense, diagnose, order or run tests, manufacture, purchase, pay, ship goods, provide individual medical advice, run non-`aozora.app` SNS outreach, handle/transmit patient-identifiable data (PHI), or contact patients or healthcare providers. Clinical and regulatory acts are licensed human work. Every capability decision is in each profile's ASCII-only `yakuwari.edn` (unlisted = blocked); `SOUL.md` points at it, and both TypeScript (`src/lib/semantic-ui-bridge.ts`, `src/lib/local-foundry-v2.ts`, `src/lib/pylori-osdk-client.ts`) and Tauri Rust (`src-tauri/src/gate.rs`, `src-tauri/src/osdk_bridge.rs`) enforce fail-closed runtime boundaries.

## Itonami DApp (Tauri v3 + Palantir OSDK)

- **Ontology RID**: `ri.ontology.yataverse.ontology.pylori`（10 Object Types / 11 Link Types / 13 Actions in `ontology/ontology.mts`）
- **Privacy & Surface Separation**: [`docs/privacy-policy-draft.md`](./docs/privacy-policy-draft.md) · Default `public-user` Store builds omit internal-mode controls; set `VITE_PYLORI_OPERATOR_MODE=true` only in internal operator builds. Includes on-device `clear-personal-journey-steps` wipe action.
- **Runtime Profile**: `restricted-wasm-v1` (`app-descriptor.json`), `phiPolicy: device-only-no-egress`
- **Tooling**: `pnpm@10.17.1`, `.ts`/`.tsx`/`.mts` only (zero `.mjs`, zero `package-lock.json`, zero `jp-go-dds`)
- **Commands**:
  - `pnpm install`
  - `pnpm run osdk:all`
  - `pnpm run check`
  - `pnpm test`
  - `pnpm run build`
  - `pnpm run tauri:test`

## Source of truth & Evidence Scripts

- `hermes/profiles/<name>/` is the durable source.
- `.env` (API keys) exists on a runtime host only and is never committed.
- Catalogs start empty on purpose: entries require a verified official URL, verbatim quote, and retrieved date (`workspace/sources.edn`). `:url :unverified` is UNVERIFIED, not valid.
- Measurement of record: `scripts/<name>_evidence.py` (read-only, local files, no network).
- Regenerating profiles into the repo without modifying host runtime files: `python3 scripts/gen-profiles.py --repo-only`.
