import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NON_MEDICAL_DISCLAIMER } from "../../ontology/seed";
import { ItonamiOsdkRoot } from "../components/ItonamiOsdkRoot";
import { PyloriApp } from "../components/PyloriApp";
import { createPyloriOsdkClient } from "../lib/pylori-osdk-client";

function renderPylori(options?: { allowOperatorMode?: boolean }) {
  const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
  const utils = render(
    <ItonamiOsdkRoot client={bundle.client} defaultTheme="light">
      <PyloriApp bundle={bundle} allowOperatorMode={options?.allowOperatorMode} />
    </ItonamiOsdkRoot>,
  );
  return { bundle, ...utils };
}

describe("Pylori UI + OSDK Action confirmation workflows", () => {
  it("defaults to clean Store/public-user build without operator switcher, unverified drafts, or internal catalogs", async () => {
    renderPylori();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /ピロリ菌 啓発・受診準備/,
    );
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent(/駆除支援/);
    expect(screen.getByRole("note", { name: "非医療行為の免責表示" })).toHaveTextContent(
      NON_MEDICAL_DISCLAIMER,
    );
    expect(screen.getByRole("note", { name: "非医療行為の免責表示" })).toHaveTextContent(
      /症状がある・つらいときは/,
    );

    await waitFor(() => {
      expect(screen.getByText(/公開準備が整うまで未検証ドラフトは表示されません/)).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "一般向けガイド" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "受診前チェックリスト（端末内）" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "内部台帳・運用モードへ切替" })).toBeNull();
    expect(screen.queryByRole("button", { name: "検査・製剤カタログ（内部台帳）" })).toBeNull();
    expect(screen.queryByRole("button", { name: "薬剤師・配布計画（内部台帳）" })).toBeNull();
    expect(screen.queryByRole("button", { name: "6 Bot Profile・監査（内部台帳）" })).toBeNull();
    expect(screen.queryByText(/Aozora.app 啓発投稿草稿/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "ダークテーマへ切替" }));
    expect(screen.getByRole("button", { name: "ライトテーマへ切替" })).toBeInTheDocument();
  });

  it("allows internal operators when explicitly enabled to inspect ledgers and enforce AOZORA_CHANNEL_FORBIDDEN", async () => {
    renderPylori({ allowOperatorMode: true });

    await waitFor(() => {
      expect(screen.getByText(/公開準備が整うまで未検証ドラフトは表示されません/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "内部台帳・運用モードへ切替" }));
    await waitFor(() => {
      expect(screen.getByText(/ピロリ菌とは何か/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Aozora.app 啓発投稿草稿/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("発信チャネル (aozora.app のみ)"), {
      target: { value: "x.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aozora.app 草稿を作成 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/AOZORA_CHANNEL_FORBIDDEN/);
    });

    fireEvent.click(screen.getByRole("button", { name: "6 Bot Profile・監査（内部台帳）" }));
    await waitFor(() => {
      expect(screen.getByText("pylori-awareness")).toBeInTheDocument();
    });
    expect(screen.getByText("pylori-program")).toBeInTheDocument();
    expect(screen.getByText("pylori-formulary")).toBeInTheDocument();
    expect(screen.getByText("pylori-pharmacy")).toBeInTheDocument();
    expect(screen.getByText("pylori-distribution")).toBeInTheDocument();
    expect(screen.getByText("pylori-testing")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "検査・製剤カタログ（内部台帳）" }));
    expect(screen.getByText(/尿素呼気試験（Urea Breath Test）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "薬剤師・配布計画（内部台帳）" }));
    expect(screen.getByText("GLOBAL-BASELINE")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "利用者表示へ戻す" }));
    expect(screen.queryByRole("button", { name: "検査・製剤カタログ（内部台帳）" })).toBeNull();
  });

  it("completes VALIDATE_ONLY -> confirmation dialog -> commit for journey add & bulk wipe without native form submit", async () => {
    const { container } = renderPylori();

    expect(container.querySelector("form")).toBeNull();

    await waitFor(() => {
      expect(screen.getByText(/公開準備が整うまで未検証ドラフトは表示されません/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "受診前チェックリスト（端末内）" }));
    expect(screen.getAllByText(/この内容は端末の外に送られません/).length).toBeGreaterThanOrEqual(1);

    const titleInput = screen.getByLabelText("チェック項目タイトル");
    fireEvent.change(titleInput, { target: { value: "主治医に確認したい質問リストを作成する" } });
    fireEvent.click(screen.getByRole("button", { name: "端末内チェック項目を追加 (OSDK)" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "実行を確定" }));

    await waitFor(() => {
      expect(screen.getByText("主治医に確認したい質問リストを作成する")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "端末内データを一括削除 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "端末内データを削除" }));

    await waitFor(() => {
      expect(screen.queryByText("主治医に確認したい質問リストを作成する")).toBeNull();
    });
  });

  it("surfaces accessible role=alert errors when PHI or medical-boundary/advertising violations are submitted", async () => {
    renderPylori();

    await waitFor(() => {
      expect(screen.getByText(/公開準備が整うまで未検証ドラフトは表示されません/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "受診前チェックリスト（端末内）" }));
    fireEvent.change(screen.getByLabelText("チェック項目タイトル"), {
      target: { value: "患者名: テスト太郎 必ず治る薬を処方します" },
    });
    fireEvent.click(screen.getByRole("button", { name: "端末内チェック項目を追加 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/PHI_DATA_BLOCKED/);
    });

    fireEvent.change(screen.getByLabelText("チェック項目タイトル"), {
      target: { value: "タケキャブを1日2回 20mg 服用して除菌率95%を目指す" },
    });
    fireEvent.click(screen.getByRole("button", { name: "端末内チェック項目を追加 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/MEDICAL_BOUNDARY_BLOCKED/);
    });
  });
});
