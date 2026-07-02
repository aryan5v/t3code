import {
  ProviderDriverKind,
  ProviderInstanceId,
  type MeldSettings,
  type ProviderInstanceConfig,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  buildMeldKickoffPrompt,
  buildPreviewMeldWorkflowSnapshot,
} from "./MeldWorkflowExperience.logic";

const settings = (overrides: Partial<MeldSettings["workflow"]> = {}): MeldSettings => ({
  smartMode: true,
  routingPolicy: "balanced",
  quotaPolicy: "conserve",
  verification: "important_only",
  providerOverrides: {},
  workflow: {
    mode: "guided",
    maxParallelWorkers: 2,
    maxDepth: 1,
    quotaWarnRemainingFraction: 0.1,
    quotaHardRouteRemainingFraction: 0.05,
    allowRepair: true,
    roles: {},
    ...overrides,
  },
});

const providerInstances: Record<string, ProviderInstanceConfig> = {
  codex_work: {
    driver: ProviderDriverKind.make("codex"),
    displayName: "Codex Work",
  },
  codex_personal: {
    driver: ProviderDriverKind.make("codex"),
    displayName: "Codex Personal",
  },
};

describe("MeldWorkflowExperience logic", () => {
  it("builds a visible planner-worker-reviewer preview graph", () => {
    const preview = buildPreviewMeldWorkflowSnapshot({
      goal: "Continue building Meld Code",
      settings: settings(),
      providerInstances,
      now: "2026-07-02T20:00:00Z",
    });

    expect(preview.status).toBe("awaiting_approval");
    expect(preview.tasks.map((task) => task.role)).toEqual([
      "architect",
      "code_mapper",
      "worker",
      "worker",
      "qa_verifier",
      "reviewer",
      "repair",
    ]);
    expect(preview.tasks.find((task) => task.id === "final-review")?.dependsOn).toEqual(["verify"]);
  });

  it("respects role provider allowlists for multi-account routing previews", () => {
    const preview = buildPreviewMeldWorkflowSnapshot({
      goal: "Ship a task",
      settings: settings({
        roles: {
          architect: {
            enabled: true,
            modelTier: "frontier",
            providerAllowlist: [ProviderInstanceId.make("codex_personal")],
            providerDenylist: [],
            sandboxMode: "read-only",
            approvalPolicy: "on-request",
            maxParallel: 1,
            invocationInstructions: "Plan only.",
          },
        },
      }),
      providerInstances,
    });

    expect(preview.tasks[0]?.modelSelection?.instanceId).toBe(
      ProviderInstanceId.make("codex_personal"),
    );
  });

  it("includes mode, quota, and handoff expectations in the kickoff prompt", () => {
    const prompt = buildMeldKickoffPrompt({
      goal: "Refactor the provider registry",
      settings: settings(),
    });

    expect(prompt).toContain("Start a Meld multi-agent workflow.");
    expect(prompt).toContain("Warn at 10% remaining; hard-route at 5% remaining");
    expect(prompt).toContain("Use handoff packets when routing between providers or accounts.");
  });
});
