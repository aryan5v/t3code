import {
  MELD_AGENT_ROLE_DEFINITIONS,
  type MeldSettings,
  type MeldWorkflowHandoffPacket,
  type MeldWorkflowMode,
  type MeldWorkflowReview,
  type MeldWorkflowRole,
  type MeldWorkflowSnapshot,
  type MeldWorkflowTask,
  type MeldWorkflowTaskId,
  type ModelSelection,
  type ProviderInstanceId,
  type ThreadId,
} from "@t3tools/contracts";
import {
  buildMeldHandoffPacket,
  decideMeldRoleRoute,
  type MeldRoutingCandidate,
} from "../provider/MeldRouter.ts";

export interface MeldWorkflowStartInput {
  readonly workflowId: string;
  readonly rootThreadId: ThreadId;
  readonly goal: string;
  readonly settings: MeldSettings;
  readonly createdAt: string;
}

export interface MeldRoleSelectionInput {
  readonly role: MeldWorkflowRole;
  readonly settings: MeldSettings;
  readonly currentInstanceId: ProviderInstanceId;
  readonly candidates: ReadonlyArray<MeldRoutingCandidate>;
  readonly requested?: ModelSelection | undefined;
  readonly taskText?: string | undefined;
}

export interface MeldTaskReport {
  readonly taskId: MeldWorkflowTaskId;
  readonly summary: string;
  readonly changedFiles: ReadonlyArray<string>;
  readonly checksRun: ReadonlyArray<string>;
  readonly knownFailures: ReadonlyArray<string>;
}

export function createMeldWorkflowSnapshot(input: MeldWorkflowStartInput): MeldWorkflowSnapshot {
  const mode = input.settings.workflow.mode;
  const tasks = createInitialMeldWorkflowTasks(input.goal);
  return {
    id: input.workflowId,
    rootThreadId: input.rootThreadId,
    goal: input.goal,
    mode,
    status: statusForInitialMode(mode),
    tasks,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
  };
}

export function createInitialMeldWorkflowTasks(goal: string): MeldWorkflowTask[] {
  return [
    {
      id: "architect-plan",
      role: "architect",
      title: "Create project plan",
      instructions: `Plan the project kickoff for: ${goal}`,
      status: "queued",
      dependsOn: [],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
    {
      id: "code-map",
      role: "code_mapper",
      title: "Map implementation surface",
      instructions: "Find the relevant files, existing patterns, and integration risks.",
      status: "queued",
      dependsOn: ["architect-plan"],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
    {
      id: "implement",
      role: "worker",
      title: "Implement accepted plan",
      instructions: "Build the accepted plan with scoped changes and report checks.",
      status: "queued",
      dependsOn: ["code-map"],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
    {
      id: "verify",
      role: "qa_verifier",
      title: "Verify implementation",
      instructions: "Run relevant tests/checks and report failures with reproduction steps.",
      status: "queued",
      dependsOn: ["implement"],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
    {
      id: "final-review",
      role: "reviewer",
      title: "Final code review",
      instructions: "Review the final diff against the accepted plan and verification results.",
      status: "queued",
      dependsOn: ["verify"],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
  ];
}

export function createMeldWorkflowTasksFromPlan(planMarkdown: string): MeldWorkflowTask[] {
  const lines = planMarkdown
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^([-*]\s+|\d+\.\s+)/.test(line))
    .map((line) =>
      line
        .replace(/^[-*]\s+/, "")
        .replace(/^\d+\.\s+/, "")
        .trim(),
    )
    .filter((line) => line.length > 0);
  const workerLines = lines.length > 0 ? lines : ["Implement the accepted plan."];
  const tasks: MeldWorkflowTask[] = [
    {
      id: "code-map",
      role: "code_mapper",
      title: "Map implementation surface",
      instructions: "Find the relevant files, existing patterns, and integration risks.",
      status: "queued",
      dependsOn: [],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    },
  ];
  for (const [index, line] of workerLines.entries()) {
    const id = `worker-${index + 1}` as MeldWorkflowTaskId;
    tasks.push({
      id,
      role: "worker",
      title: line.slice(0, 80),
      instructions: line,
      status: "queued",
      dependsOn: ["code-map"],
      changedFiles: [],
      checksRun: [],
      knownFailures: [],
    });
  }
  tasks.push({
    id: "verify",
    role: "qa_verifier",
    title: "Verify implementation",
    instructions: "Run relevant tests/checks and report failures with reproduction steps.",
    status: "queued",
    dependsOn: workerLines.map((_, index) => `worker-${index + 1}` as MeldWorkflowTaskId),
    changedFiles: [],
    checksRun: [],
    knownFailures: [],
  });
  tasks.push({
    id: "final-review",
    role: "reviewer",
    title: "Final code review",
    instructions: "Review the final diff against the accepted plan and verification results.",
    status: "queued",
    dependsOn: ["verify"],
    changedFiles: [],
    checksRun: [],
    knownFailures: [],
  });
  return tasks;
}

export function selectMeldModelForRole(input: MeldRoleSelectionInput): ModelSelection | undefined {
  const decision = decideMeldRoleRoute({
    settings: input.settings,
    role: input.role,
    requested: input.requested,
    currentInstanceId: input.currentInstanceId,
    candidates: input.candidates,
    taskText: input.taskText,
  });
  return decision?.selected.modelSelection;
}

export function assignReadyMeldTasks(input: {
  readonly tasks: ReadonlyArray<MeldWorkflowTask>;
  readonly settings: MeldSettings;
}): MeldWorkflowTask[] {
  const completed = new Set(
    input.tasks.filter((task) => task.status === "completed").map((task) => task.id),
  );
  const runningCount = input.tasks.filter(
    (task) => task.status === "assigned" || task.status === "running",
  ).length;
  const slots = Math.max(0, input.settings.workflow.maxParallelWorkers - runningCount);
  if (slots === 0) return [];
  return input.tasks
    .filter((task) => task.status === "queued")
    .filter((task) => task.dependsOn.every((dependency) => completed.has(dependency)))
    .slice(0, slots);
}

export function applyMeldTaskReport(input: {
  readonly tasks: ReadonlyArray<MeldWorkflowTask>;
  readonly report: MeldTaskReport;
}): MeldWorkflowTask[] {
  return input.tasks.map((task) =>
    task.id === input.report.taskId
      ? {
          ...task,
          status: input.report.knownFailures.length > 0 ? "failed" : "completed",
          summary: input.report.summary,
          changedFiles: Array.from(input.report.changedFiles),
          checksRun: Array.from(input.report.checksRun),
          knownFailures: Array.from(input.report.knownFailures),
        }
      : task,
  );
}

export function createMeldPlannerPrompt(goal: string): string {
  return [
    MELD_AGENT_ROLE_DEFINITIONS.architect.invocationInstructions,
    "",
    "Return a concise plan with numbered implementation tasks, dependencies, risks, and acceptance checks.",
    "",
    `Goal:\n${goal}`,
  ].join("\n");
}

export function createMeldWorkerPrompt(input: {
  readonly goal: string;
  readonly acceptedPlanMarkdown: string;
  readonly task: MeldWorkflowTask;
  readonly handoff?: MeldWorkflowHandoffPacket | undefined;
}): string {
  const handoff = input.handoff ? `\n\nHandoff packet:\n${formatHandoff(input.handoff)}` : "";
  return [
    MELD_AGENT_ROLE_DEFINITIONS[input.task.role].invocationInstructions,
    "",
    `Goal:\n${input.goal}`,
    "",
    `Accepted plan:\n${input.acceptedPlanMarkdown}`,
    "",
    `Assigned task:\n${input.task.instructions}`,
    handoff,
  ].join("\n");
}

export function createMeldReviewerPrompt(input: {
  readonly goal: string;
  readonly acceptedPlanMarkdown: string;
  readonly taskReports: ReadonlyArray<MeldTaskReport>;
}): string {
  return [
    MELD_AGENT_ROLE_DEFINITIONS.reviewer.invocationInstructions,
    "",
    `Goal:\n${input.goal}`,
    "",
    `Accepted plan:\n${input.acceptedPlanMarkdown}`,
    "",
    "Worker reports:",
    ...input.taskReports.map(
      (report) =>
        `- ${report.taskId}: ${report.summary}; files=${report.changedFiles.join(", ") || "none"}; checks=${report.checksRun.join(", ") || "none"}; failures=${report.knownFailures.join(", ") || "none"}`,
    ),
    "",
    "Return a verdict of pass, fail, or needs_repair with concrete findings.",
  ].join("\n");
}

export function createMeldRerouteHandoff(input: {
  readonly goal: string;
  readonly acceptedPlanMarkdown: string;
  readonly task: MeldWorkflowTask;
  readonly selectedModel: ModelSelection;
  readonly fromProviderInstanceId?: ProviderInstanceId | undefined;
  readonly toProviderInstanceId: ProviderInstanceId;
}): MeldWorkflowHandoffPacket {
  return buildMeldHandoffPacket({
    originalGoal: input.goal,
    acceptedPlanMarkdown: input.acceptedPlanMarkdown,
    currentTask: input.task.instructions,
    priorAgentSummary: input.task.summary,
    changedFiles: input.task.changedFiles,
    checksRun: input.task.checksRun,
    knownFailures: input.task.knownFailures,
    selectedModel: input.selectedModel,
    fromProviderInstanceId: input.fromProviderInstanceId,
    toProviderInstanceId: input.toProviderInstanceId,
    role: input.task.role,
  });
}

export function shouldTriggerMeldRepair(input: {
  readonly review: MeldWorkflowReview;
  readonly repairAttempts: number;
  readonly settings: MeldSettings;
}): boolean {
  return (
    input.settings.workflow.allowRepair &&
    input.repairAttempts === 0 &&
    input.review.verdict === "needs_repair"
  );
}

function statusForInitialMode(mode: MeldWorkflowMode): MeldWorkflowSnapshot["status"] {
  switch (mode) {
    case "auto":
      return "planning";
    case "manual":
    case "guided":
    default:
      return "awaiting_approval";
  }
}

function formatHandoff(handoff: MeldWorkflowHandoffPacket): string {
  return [
    `Original goal: ${handoff.originalGoal}`,
    `Current task: ${handoff.currentTask}`,
    `Prior summary: ${handoff.priorAgentSummary}`,
    `Changed files: ${handoff.changedFiles.join(", ") || "none"}`,
    `Checks run: ${handoff.checksRun.join(", ") || "none"}`,
    `Known failures: ${handoff.knownFailures.join(", ") || "none"}`,
    `Continue on: ${handoff.selectedModel.instanceId} / ${handoff.selectedModel.model}`,
    handoff.continuationInstructions,
  ].join("\n");
}
