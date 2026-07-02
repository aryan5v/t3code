import type {
  MeldWorkflowRole,
  MeldWorkflowSnapshot,
  MeldWorkflowTask,
  ModelSelection,
} from "@t3tools/contracts";

export type MeldWorkflowBoardTone = "neutral" | "active" | "success" | "warning" | "danger";

export interface MeldWorkflowBoardItem {
  readonly id: string;
  readonly label: string;
  readonly role: MeldWorkflowRole;
  readonly status: string;
  readonly tone: MeldWorkflowBoardTone;
  readonly detail: string;
  readonly modelLabel: string | null;
}

const ROLE_LABELS: Record<MeldWorkflowRole, string> = {
  architect: "Planner",
  code_mapper: "Mapper",
  worker: "Worker",
  reviewer: "Reviewer",
  docs_researcher: "Docs",
  qa_verifier: "Verifier",
  repair: "Repair",
};

export function buildMeldWorkflowBoardItems(
  snapshot: MeldWorkflowSnapshot,
): MeldWorkflowBoardItem[] {
  return snapshot.tasks.map((task) => ({
    id: task.id,
    label: `${ROLE_LABELS[task.role]} · ${task.title}`,
    role: task.role,
    status: task.status,
    tone: toneForTask(task),
    detail: detailForTask(task),
    modelLabel: task.modelSelection ? formatMeldModelSelection(task.modelSelection) : null,
  }));
}

export function getMeldWorkflowBoardSummary(snapshot: MeldWorkflowSnapshot): string {
  const completed = snapshot.tasks.filter((task) => task.status === "completed").length;
  const failed = snapshot.tasks.filter((task) => task.status === "failed").length;
  const active = snapshot.tasks.filter(
    (task) => task.status === "assigned" || task.status === "running",
  ).length;
  if (snapshot.finalReview) {
    return `Review ${snapshot.finalReview.verdict}: ${snapshot.finalReview.summary}`;
  }
  if (failed > 0) return `${failed} task${failed === 1 ? "" : "s"} need attention`;
  if (active > 0) return `${active} active, ${completed} completed`;
  return `${completed}/${snapshot.tasks.length} completed`;
}

export function formatMeldModelSelection(selection: ModelSelection): string {
  return `${selection.instanceId} / ${selection.model}`;
}

function toneForTask(task: MeldWorkflowTask): MeldWorkflowBoardTone {
  switch (task.status) {
    case "completed":
      return "success";
    case "failed":
    case "blocked":
      return "danger";
    case "assigned":
    case "running":
      return "active";
    default:
      return task.knownFailures.length > 0 ? "warning" : "neutral";
  }
}

function detailForTask(task: MeldWorkflowTask): string {
  if (task.knownFailures.length > 0) return task.knownFailures.join("; ");
  if (task.summary) return task.summary;
  if (task.checksRun.length > 0) return `Checks: ${task.checksRun.join(", ")}`;
  return task.instructions;
}
