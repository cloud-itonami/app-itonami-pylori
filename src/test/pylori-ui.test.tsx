import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NON_MEDICAL_DISCLAIMER } from "../../ontology/seed";
import { ItonamiOsdkRoot } from "../components/ItonamiOsdkRoot";
import { PyloriApp } from "../components/PyloriApp";
import { createPyloriOsdkClient } from "../lib/pylori-osdk-client";

function renderPylori() {
  const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
  render(
    <ItonamiOsdkRoot client={bundle.client} defaultTheme="light">
      <PyloriApp bundle={bundle} />
    </ItonamiOsdkRoot>,
  );
  return bundle;
}

describe("Pylori UI + OSDK Action confirmation workflows", () => {
  it("renders non-medical disclaimer banner, all 5 tabs, theme toggle, and all 6 bot profiles", async () => {
    renderPylori();

    expect(screen.getByRole("note", { name: "非医療行為の免責表示" })).toHaveTextContent(
      NON_MEDICAL_DISCLAIMER,
    );

    for (const tabLabel of [
      "啓蒙・受診ガイド",
      "検査・除菌ナビ（端末内）",
      "検査・製剤カタログ",
      "薬剤師・配布計画",
      "6 Bot Profile・監査",
    ]) {
      expect(screen.getByRole("button", { name: tabLabel })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "ダークテーマへ切替" }));
    expect(screen.getByRole("button", { name: "ライトテーマへ切替" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "6 Bot Profile・監査" }));
    await waitFor(() => {
      expect(screen.getByText("pylori-awareness")).toBeInTheDocument();
    });
    expect(screen.getByText("pylori-program")).toBeInTheDocument();
    expect(screen.getByText("pylori-formulary")).toBeInTheDocument();
    expect(screen.getByText("pylori-pharmacy")).toBeInTheDocument();
    expect(screen.getByText("pylori-distribution")).toBeInTheDocument();
    expect(screen.getByText("pylori-testing")).toBeInTheDocument();
  });

  it("switches across Awareness, Journey, Clinical Catalog, Pharmacy & Supply, and Profiles tabs", async () => {
    renderPylori();

    await waitFor(() => {
      expect(screen.getByText(/ピロリ菌とは何か/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "検査・除菌ナビ（端末内）" }));
    expect(screen.getByText(/deviceOnlyFlag=true · PHI 外部送信禁止/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "検査・製剤カタログ" }));
    expect(screen.getByText(/尿素呼気試験（Urea Breath Test）/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "薬剤師・配布計画" }));
    expect(screen.getByText("GLOBAL-BASELINE")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "6 Bot Profile・監査" }));
    expect(screen.getByText(/領域別 安全・法務境界マトリクス/)).toBeInTheDocument();
  });

  it("completes VALIDATE_ONLY -> confirmation dialog -> commit for an on-device journey step without native form submit", async () => {
    const { container } = (() => {
      const bundle = createPyloriOsdkClient({ preferTauriBridge: false });
      return render(
        <ItonamiOsdkRoot client={bundle.client} defaultTheme="light">
          <PyloriApp bundle={bundle} />
        </ItonamiOsdkRoot>,
      );
    })();

    expect(container.querySelector("form")).toBeNull();

    await waitFor(() => {
      expect(screen.getByText(/ピロリ菌とは何か/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "検査・除菌ナビ（端末内）" }));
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
  });

  it("surfaces accessible role=alert errors when PHI, medical-boundary violations, or non-Aozora channels are submitted", async () => {
    renderPylori();

    await waitFor(() => {
      expect(screen.getByText(/ピロリ菌とは何か/)).toBeInTheDocument();
    });

    // Reject non-Aozora channel
    fireEvent.change(screen.getByLabelText("発信チャネル (aozora.app のみ)"), {
      target: { value: "x.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aozora.app 草稿を作成 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/AOZORA_CHANNEL_FORBIDDEN/);
    });

    // Reject PHI and medical boundary on Journey tab
    fireEvent.click(screen.getByRole("button", { name: "検査・除菌ナビ（端末内）" }));
    fireEvent.change(screen.getByLabelText("チェック項目タイトル"), {
      target: { value: "患者名: テスト太郎 必ず治る薬を処方します" },
    });
    fireEvent.click(screen.getByRole("button", { name: "端末内チェック項目を追加 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/PHI_DATA_BLOCKED/);
    });

    fireEvent.change(screen.getByLabelText("チェック項目タイトル"), {
      target: { value: "必ず治る薬を処方します" },
    });
    fireEvent.click(screen.getByRole("button", { name: "端末内チェック項目を追加 (OSDK)" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/MEDICAL_BOUNDARY_BLOCKED/);
    });
  });
});
