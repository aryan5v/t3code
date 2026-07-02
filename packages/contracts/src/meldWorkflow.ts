import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  IsoDateTime,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import {
  ModelSelection,
  ProviderApprovalPolicy,
  ProviderSandboxMode,
} from "./orchestration.ts";
import { ProviderInstanceId } from "./providerInstance.ts";

export const MeldWorkflowMode = Schema.Literals(["guided", "auto", "manual"]);
export type MeldWorkflowMode = typeof MeldWorkflowMode.Type;

export const MeldWorkflowRole = Schema.Literals([
  "architect",
  "code_mapper",
  "worker",
  "reviewer",
  "docs_researcher",
  "qa_verifier",
  "repair",
]);
export type MeldWorkflowRole = typeof MeldWorkflowRole.Type;

export const MeldWorkflowModelTier = Schema.Literals(["frontier", "balanced", "economy"]);
export type MeldWorkflowModelTier = typeof MeldWorkflowModelTier.Type;

export const MeldWorkflowTaskStatus = Schema.Literals([
  "queued",
  "assigned",
  "running",
  "completed",
  "failed",
  "blocked",
]);
export type MeldWorkflowTaskStatus = typeof MeldWorkflowTaskStatus.Type;

export const MeldWorkflowStatus = Schema.Literals([
  "planning",
  "awaiting_approval",
  "running",
  "reviewing",
  "needs_repair",
  "completed",
  "failed",
  "paused",
]);
export type MeldWorkflowStatus = typeof MeldWorkflowStatus.Type;

export const MeldReviewVerdict = Schema.Literals(["pass", "fail", "needs_repair"]);
export type MeldReviewVerdict = typeof MeldReviewVerdict.Type;

export const MeldWorkflowId = TrimmedNonEmptyString;
export type MeldWorkflowId = typeof MeldWorkflowId.Type;

export const MeldWorkflowTaskId = TrimmedNonEmptyString;
export type MeldWorkflowTaskId = typeof MeldWorkflowTaskId.Type;

export const MeldAgentRoleDefinition = Schema.Struct({
  role: MeldWorkflowRole,
  title: TrimmedNonEmptyString,
  description: TrimmedNonEmptyString,
  defaultModelTier: MeldWorkflowModelTier,
  sandboxMode: ProviderSandboxMode,
  approvalPolicy: ProviderApprovalPolicy,
  invocationInstructions: TrimmedNonEmptyString,
});
export type MeldAgentRoleDefinition = typeof MeldAgentRoleDefinition.Type;

export const MELD_AGENT_ROLE_DEFINITIONS = {
  architect: {
    role: "architect",
    title: "Architect",
    description: "Frontier planner that maps the repo and decomposes the project.",
    defaultModelTier: "frontier",
    sandboxMode: "read-only",
    approvalPolicy: "on-request",
    invocationInstructions:
      "Produce an implementation plan, task graph, risks, and acceptance criteria. Do not edit files.",
  },
  code_mapper: {
    role: "code_mapper",
    title: "Code Mapper",
    description: "Read-only explorer that finds ownership, entrypoints, and likely change sites.",
    defaultModelTier: "economy",
    sandboxMode: "read-only",
    approvalPolicy: "on-request",
    invocationInstructions:
      "Trace the relevant code paths and return concise file/symbol evidence for workers.",
  },
  worker: {
    role: "worker",
    title: "Worker",
    description: "Implementation agent for a bounded task from the accepted plan.",
    defaultModelTier: "economy",
    sandboxMode: "workspace-write",
    approvalPolicy: "on-failure",
    invocationInstructions:
      "Implement exactly the assigned task, keep changes scoped, run relevant checks, and report a handoff summary.",
  },
  reviewer: {
    role: "reviewer",
    title: "Reviewer",
    description: "Frontier reviewer that checks correctness, regressions, security, and tests.",
    defaultModelTier: "frontier",
    sandboxMode: "read-only",
    approvalPolicy: "on-request",
    invocationInstructions:
      "Review the final diff against the accepted plan. Return pass, fail, or needs_repair with concrete findings.",
  },
  docs_researcher: {
    role: "docs_researcher",
    title: "Docs Researcher",
    description: "Read-only verifier for APIs, framework behavior, and docs-backed claims.",
    defaultModelTier: "balanced",
    sandboxMode: "read-only",
    approvalPolicy: "on-request",
    invocationInstructions:
      "Verify documentation-sensitive assumptions and return links, versions, and exact guidance.",
  },
  qa_verifier: {
    role: "qa_verifier",
    title: "QA Verifier",
    description: "Verifier that runs or recommends checks for the implemented workflow.",
    defaultModelTier: "balanced",
    sandboxMode: "workspace-write",
    approvalPolicy: "on-failure",
    invocationInstructions:
      "Run the agreed checks when possible, identify failures, and return reproduction details.",
  },
  repair: {
    role: "repair",
    title: "Repair Worker",
    description: "Focused worker that fixes reviewer or verifier failures once.",
    defaultModelTier: "balanced",
    sandboxMode: "workspace-write",
    approvalPolicy: "on-failure",
    invocationInstructions:
      "Address only the review findings assigned for repair, then report changed files and checks.",
  },
} as const satisfies Record<MeldWorkflowRole, MeldAgentRoleDefinition>;

export const MeldWorkflowTask = Schema.Struct({
  id: MeldWorkflowTaskId,
  role: MeldWorkflowRole,
  title: TrimmedNonEmptyString,
  instructions: TrimmedNonEmptyString,
  status: MeldWorkflowTaskStatus.pipe(Schema.withDecodingDefault(Effect.succeed("queued"))),
  dependsOn: Schema.Array(MeldWorkflowTaskId).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  assignedThreadId: Schema.optional(ThreadId),
  modelSelection: Schema.optional(ModelSelection),
  summary: Schema.optional(TrimmedNonEmptyString),
  changedFiles: Schema.Array(TrimmedNonEmptyString).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  checksRun: Schema.Array(TrimmedNonEmptyString).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  knownFailures: Schema.Array(TrimmedNonEmptyString).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
});
export type MeldWorkflowTask = typeof MeldWorkflowTask.Type;

export const MeldWorkflowHandoffPacket = Schema.Struct({
  originalGoal: TrimmedNonEmptyString,
  acceptedPlanMarkdown: TrimmedNonEmptyString,
  currentTask: TrimmedNonEmptyString,
  priorAgentSummary: TrimmedNonEmptyString,
  changedFiles: Schema.Array(TrimmedNonEmptyString),
  checksRun: Schema.Array(TrimmedNonEmptyString),
  knownFailures: Schema.Array(TrimmedNonEmptyString),
  continuationInstructions: TrimmedNonEmptyString,
  selectedModel: ModelSelection,
  fromProviderInstanceId: Schema.optional(ProviderInstanceId),
  toProviderInstanceId: ProviderInstanceId,
});
export type MeldWorkflowHandoffPacket = typeof MeldWorkflowHandoffPacket.Type;

export const MeldWorkflowReview = Schema.Struct({
  verdict: MeldReviewVerdict,
  reviewerModelSelection: ModelSelection,
  findings: Schema.Array(TrimmedNonEmptyString),
  summary: TrimmedNonEmptyString,
  completedAt: IsoDateTime,
});
export type MeldWorkflowReview = typeof MeldWorkflowReview.Type;

export const MeldWorkflowSnapshot = Schema.Struct({
  id: MeldWorkflowId,
  rootThreadId: ThreadId,
  goal: TrimmedNonEmptyString,
  mode: MeldWorkflowMode,
  status: MeldWorkflowStatus,
  acceptedPlanMarkdown: Schema.optional(TrimmedNonEmptyString),
  tasks: Schema.Array(MeldWorkflowTask),
  finalReview: Schema.optional(MeldWorkflowReview),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type MeldWorkflowSnapshot = typeof MeldWorkflowSnapshot.Type;
