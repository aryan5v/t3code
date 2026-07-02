import { ProviderInstanceId, ThreadId, type MeldWorkflowSnapshot } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  buildMeldWorkflowBoardItems,
  getMeldWorkflowBoardSummary,
} from "./MeldWorkflowBoard.logic";

const snapshot = (overrides: Partial<MeldWorkflowSnapshot> = {}): MeldWorkflowSnapshot => ({
  id: "wf-1",
  rootThreadId: ThreadId.make("thread-1"),
  goal: "Build workflow UI",
  mode: "guided",
  status: "running",
  createdAt: "2026-07-02T17:00:00Z",
  updatedAt: "2026-07-02T17:00:00Z",
  tasks: [
    {
      id: "architect-plan",
      role: "architect",
      title: "Create plan",
      instructions: "Plan it",
      status: "completed",
      dependsOn: [],
      modelSelection: {
        instanceId: ProviderInstanceId.make("codex"),
        model: "gpt-5.4",
      },
      summary: "Plan accepted",
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
    {
      id: "worker-1",
      role: "worker",
      title: "Build UI",
      instructions: "Build it",
      status: "running",
      dependsOn: ["architect-plan"],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
  ],
  ...overrides,
});

describe("MeldWorkflowBoard logic", () => {
  it("builds board items with role labels, tones, and model labels", () => {
    const items = buildMeldWorkflowBoardItems(snapshot());

    expect(items[0]?.label).toBe("Planner · Create plan");
    expect(items[0]?.tone).toBe("success");
    expect(items[0]?.modelLabel).toBe("codex / gpt-5.4");
    expect(items[1]?.tone).toBe("active");
  });

  it("summarizes active and final review state", () => {
    expect(getMeldWorkflowBoardSummary(snapshot())).toBe("1 active, 1 completed");
    expect(
      getMeldWorkflowBoardSummary(
        snapshot({
          finalReview: {
            verdict: "pass",
            reviewerModelSelection: {
              instanceId: ProviderInstanceId.make("codex"),
              model: "gpt-5.4",
            },
            findings: [],
            summary: "Ready to ship",
            completedAt: "2026-07-02T18:00:00Z",
          },
        }),
      ),
    ).toBe("Review pass: Ready to ship");
  });
});
