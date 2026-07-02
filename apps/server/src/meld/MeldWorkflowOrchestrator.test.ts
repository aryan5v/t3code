import {
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
  type MeldSettings,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import type { MeldRoutingCandidate } from "../provider/MeldRouter.ts";
import {
  applyMeldTaskReport,
  assignReadyMeldTasks,
  createMeldPlannerPrompt,
  createMeldRerouteHandoff,
  createMeldReviewerPrompt,
  createMeldWorkflowSnapshot,
  createMeldWorkflowTasksFromPlan,
  selectMeldModelForRole,
  shouldTriggerMeldRepair,
} from "./MeldWorkflowOrchestrator.ts";

const codex = ProviderDriverKind.make("codex");
const opencode = ProviderDriverKind.make("opencode");
const claude = ProviderDriverKind.make("claudeAgent");

const settings = (overrides: Partial<MeldSettings> = {}): MeldSettings => ({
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
  },
  ...overrides,
});

const candidate = (
  rawId: string,
  driverKind: typeof codex,
  model: string,
): MeldRoutingCandidate => {
  const instanceId = ProviderInstanceId.make(rawId);
  return {
    instanceId,
    driverKind,
    enabled: true,
    hasActiveSession: true,
    modelSelection: { instanceId, model },
  };
};

describe("MeldWorkflowOrchestrator", () => {
  it("creates guided workflows awaiting user approval by default", () => {
    const snapshot = createMeldWorkflowSnapshot({
      workflowId: "wf-1",
      rootThreadId: ThreadId.make("thread-1"),
      goal: "Build a settings page",
      settings: settings(),
      createdAt: "2026-07-02T17:00:00Z",
    });

    expect(snapshot.mode).toBe("guided");
    expect(snapshot.status).toBe("awaiting_approval");
    expect(snapshot.tasks[0]?.role).toBe("architect");
  });

  it("parses plan bullets into parallel worker tasks with verification and review", () => {
    const tasks = createMeldWorkflowTasksFromPlan("- Add API\n- Build UI\n- Write tests");

    expect(tasks.filter((task) => task.role === "worker")).toHaveLength(3);
    expect(tasks.at(-1)?.role).toBe("reviewer");
    expect(tasks.at(-1)?.dependsOn).toEqual(["verify"]);
  });

  it("respects worker-pool concurrency and dependencies", () => {
    const tasks = createMeldWorkflowTasksFromPlan("- Add API\n- Build UI\n- Write tests").map(
      (task) => (task.id === "code-map" ? { ...task, status: "completed" as const } : task),
    );

    const ready = assignReadyMeldTasks({ tasks, settings: settings() });

    expect(ready).toHaveLength(2);
    expect(ready.every((task) => task.role === "worker")).toBe(true);
  });

  it("selects frontier providers for reviewer roles and cheaper providers for workers", () => {
    const candidates = [
      candidate("opencode", opencode, "openai/gpt-5-mini"),
      candidate("claudeAgent", claude, "claude-sonnet-5"),
      candidate("codex", codex, "gpt-5.4"),
    ];

    expect(
      selectMeldModelForRole({
        role: "reviewer",
        settings: settings(),
        currentInstanceId: ProviderInstanceId.make("opencode"),
        candidates,
        taskText: "final review production auth changes",
      })?.instanceId,
    ).toBe(ProviderInstanceId.make("codex"));
    expect(
      selectMeldModelForRole({
        role: "worker",
        settings: settings(),
        currentInstanceId: ProviderInstanceId.make("codex"),
        candidates,
        taskText: "implement settings labels",
      })?.instanceId,
    ).toBe(ProviderInstanceId.make("opencode"));
  });

  it("builds handoff packets with continuation context", () => {
    const task = applyMeldTaskReport({
      tasks: createMeldWorkflowTasksFromPlan("- Add API"),
      report: {
        taskId: "worker-1",
        summary: "Added route but tests fail",
        changedFiles: ["apps/server/src/api.ts"],
        checksRun: ["pnpm test"],
        knownFailures: ["one assertion fails"],
      },
    }).find((item) => item.id === "worker-1")!;
    const selectedModel = {
      instanceId: ProviderInstanceId.make("opencode"),
      model: "openai/gpt-5-mini",
    };

    const handoff = createMeldRerouteHandoff({
      goal: "Build API",
      acceptedPlanMarkdown: "- Add API",
      task,
      selectedModel,
      fromProviderInstanceId: ProviderInstanceId.make("codex"),
      toProviderInstanceId: ProviderInstanceId.make("opencode"),
    });

    expect(handoff.changedFiles).toEqual(["apps/server/src/api.ts"]);
    expect(handoff.knownFailures).toEqual(["one assertion fails"]);
    expect(handoff.continuationInstructions).toContain("Continue from this handoff packet");
  });

  it("triggers only one repair loop for needs_repair reviews", () => {
    const review = {
      verdict: "needs_repair" as const,
      reviewerModelSelection: {
        instanceId: ProviderInstanceId.make("codex"),
        model: "gpt-5.4",
      },
      findings: ["Missing error path"],
      summary: "Needs one fix",
      completedAt: "2026-07-02T17:30:00Z",
    };

    expect(shouldTriggerMeldRepair({ review, repairAttempts: 0, settings: settings() })).toBe(true);
    expect(shouldTriggerMeldRepair({ review, repairAttempts: 1, settings: settings() })).toBe(
      false,
    );
  });

  it("creates role-specific prompts for planner and reviewer", () => {
    expect(createMeldPlannerPrompt("Build a dashboard")).toContain("Do not edit files");
    expect(
      createMeldReviewerPrompt({
        goal: "Build a dashboard",
        acceptedPlanMarkdown: "- Build dashboard",
        taskReports: [
          {
            taskId: "worker-1",
            summary: "Done",
            changedFiles: ["apps/web/src/dashboard.tsx"],
            checksRun: ["pnpm typecheck"],
            knownFailures: [],
          },
        ],
      }),
    ).toContain("Return a verdict");
  });
});
