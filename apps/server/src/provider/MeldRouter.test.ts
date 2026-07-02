import { ProviderDriverKind, ProviderInstanceId, type MeldSettings } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  candidateModelSelection,
  classifyMeldQuotaRisk,
  classifyMeldTaskImportance,
  decideMeldRoute,
  decideMeldRoleRoute,
  normalizeProviderRateLimits,
  type MeldRoutingCandidate,
} from "./MeldRouter.ts";

const codex = ProviderDriverKind.make("codex");
const claude = ProviderDriverKind.make("claudeAgent");
const opencode = ProviderDriverKind.make("opencode");

const settings = (overrides: Partial<MeldSettings> = {}): MeldSettings => ({
  smartMode: true,
  routingPolicy: "balanced",
  quotaPolicy: "conserve",
  verification: "important_only",
  providerOverrides: {},
  workflow: {
    mode: "guided",
    maxParallelWorkers: 3,
    maxDepth: 1,
    quotaWarnRemainingFraction: 0.1,
    quotaHardRouteRemainingFraction: 0.05,
    allowRepair: true,
    roles: {},
  },
  ...overrides,
});

const candidate = (
  rawId: string,
  driverKind: ProviderDriverKind,
  extra: Partial<MeldRoutingCandidate> = {},
): MeldRoutingCandidate => {
  const instanceId = ProviderInstanceId.make(rawId);
  return {
    instanceId,
    driverKind,
    enabled: true,
    hasActiveSession: true,
    modelSelection: { instanceId, model: `${driverKind}-default` },
    ...extra,
  };
};

describe("MeldRouter", () => {
  it("routes away from a near-exhausted provider when another session is available", () => {
    const current = ProviderInstanceId.make("codex");
    const decision = decideMeldRoute({
      settings: settings(),
      currentInstanceId: current,
      requested: { instanceId: current, model: "gpt-5.4" },
      taskText: "fix this small bug",
      candidates: [
        candidate("codex", codex, {
          quotaState: {
            windows: [
              {
                window: "5h",
                used: 96,
                limit: 100,
                remaining: 4,
                confidence: "exact",
                source: "test",
              },
            ],
            confidence: "exact",
            source: "test",
          },
        }),
        candidate("opencode", opencode),
      ],
    });

    expect(decision?.selected.instanceId).toBe(ProviderInstanceId.make("opencode"));
    expect(decision?.rerouted).toBe(true);
  });

  it("prefers stronger providers for critical tasks under quality_first", () => {
    const current = ProviderInstanceId.make("opencode");
    const decision = decideMeldRoute({
      settings: settings({ routingPolicy: "quality_first" }),
      currentInstanceId: current,
      requested: { instanceId: current, model: "openai/gpt-5" },
      taskText: "production auth migration for billing secrets",
      candidates: [candidate("opencode", opencode), candidate("claudeAgent", claude)],
    });

    expect(decision?.taskImportance).toBe("critical");
    expect(decision?.selected.instanceId).toBe(ProviderInstanceId.make("claudeAgent"));
  });

  it("keeps a pinned provider selection", () => {
    const current = ProviderInstanceId.make("codex");
    const decision = decideMeldRoute({
      settings: settings({ routingPolicy: "quality_first" }),
      currentInstanceId: current,
      requested: {
        instanceId: current,
        model: "gpt-5.4",
        options: [{ id: "meld.pinProvider", value: true }],
      },
      taskText: "production auth migration",
      candidates: [candidate("codex", codex), candidate("claudeAgent", claude)],
    });

    expect(decision?.selected.instanceId).toBe(current);
    expect(decision?.rerouted).toBe(false);
  });

  it("normalizes CodexBar-style usage windows", () => {
    const state = normalizeProviderRateLimits({
      provider: "codex",
      usage: {
        primary: { usedPercent: 28, windowMinutes: 300, resetsAt: "2026-07-02T20:00:00Z" },
        secondary: { usedPercent: 59, windowMinutes: 10080 },
      },
    });

    expect(state?.windows).toHaveLength(2);
    expect(state?.windows[0]?.window).toBe("5h");
    expect(state?.windows[0]?.remaining).toBe(72);
    expect(state?.windows[1]?.window).toBe("7d");
  });

  it("classifies quota warning and hard-route thresholds", () => {
    const baseState = {
      windows: [
        {
          window: "5h" as const,
          used: 90,
          limit: 100,
          remaining: 10,
          confidence: "exact" as const,
          source: "test",
        },
      ],
      confidence: "exact" as const,
      source: "test",
    };

    expect(classifyMeldQuotaRisk({ state: baseState, settings: settings() })).toBe("warn");
    expect(
      classifyMeldQuotaRisk({
        state: {
          ...baseState,
          windows: [{ ...baseState.windows[0]!, used: 96, remaining: 4 }],
        },
        settings: settings(),
      }),
    ).toBe("hard-route");
  });

  it("honors disabled role settings", () => {
    const current = ProviderInstanceId.make("codex");
    const decision = decideMeldRoleRoute({
      settings: settings({
        workflow: {
          mode: "guided",
          maxParallelWorkers: 3,
          maxDepth: 1,
          quotaWarnRemainingFraction: 0.1,
          quotaHardRouteRemainingFraction: 0.05,
          allowRepair: true,
          roles: {
            worker: {
              enabled: false,
              modelTier: "economy",
              providerAllowlist: [],
              providerDenylist: [],
              sandboxMode: "workspace-write",
              approvalPolicy: "on-failure",
              maxParallel: 1,
              invocationInstructions: "",
            },
          },
        },
      }),
      role: "worker",
      currentInstanceId: current,
      candidates: [candidate("codex", codex), candidate("opencode", opencode)],
    });

    expect(decision).toBeUndefined();
  });

  it("selects provider default model when changing driver kind", () => {
    const selection = candidateModelSelection({
      requested: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
      candidateInstanceId: ProviderInstanceId.make("claudeAgent"),
      candidateDriverKind: claude,
      currentDriverKind: codex,
    });

    expect(selection.model).toBe("claude-sonnet-5");
  });

  it("classifies low-risk text as low importance", () => {
    expect(classifyMeldTaskImportance({ text: "summarize this note" })).toBe("low");
  });
});
