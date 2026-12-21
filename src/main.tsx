import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/pylori-theme.css";
import { ItonamiOsdkRoot } from "./components/ItonamiOsdkRoot";
import { PyloriApp } from "./components/PyloriApp";
import { createPyloriOsdkClient } from "./lib/pylori-osdk-client";

const bundle = createPyloriOsdkClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ItonamiOsdkRoot client={bundle.client}>
      <PyloriApp bundle={bundle} />
    </ItonamiOsdkRoot>
  </StrictMode>,
);
