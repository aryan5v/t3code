import { createFileRoute } from "@tanstack/react-router";

import { MeldWorkflowSettingsPanel } from "../components/settings/MeldWorkflowSettings";

function SettingsMeldRoute() {
  return <MeldWorkflowSettingsPanel />;
}

export const Route = createFileRoute("/settings/meld")({
  component: SettingsMeldRoute,
});
