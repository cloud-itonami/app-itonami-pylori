import type { ReactNode } from "react";
import type { Client } from "@osdk/client";
import { OsdkProvider } from "@osdk/react";
import { OsdkThemeProvider, type OsdkThemeMode } from "@osdk/react-components/experimental/theme";

export interface ItonamiOsdkRootProps {
  client: Client;
  defaultTheme?: OsdkThemeMode;
  mainId?: string;
  skipLabel?: string;
  children: ReactNode;
}

export function ItonamiOsdkRoot({
  client,
  defaultTheme = "system",
  mainId = "pylori-main",
  skipLabel = "メインコンテンツへ移動",
  children,
}: ItonamiOsdkRootProps) {
  return (
    <OsdkProvider client={client}>
      <OsdkThemeProvider defaultTheme={defaultTheme}>
        <div className="itonami-osdk-root">
          <a className="itonami-skip-link" href={`#${mainId}`}>
            {skipLabel}
          </a>
          <main id={mainId} tabIndex={-1}>
            {children}
          </main>
        </div>
      </OsdkThemeProvider>
    </OsdkProvider>
  );
}
