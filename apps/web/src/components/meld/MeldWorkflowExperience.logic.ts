import {
  MELD_AGENT_ROLE_DEFINITIONS,
  ProviderInstanceId,
  type MeldSettings,
  type MeldWorkflowModelTier,
  type MeldWorkflowRole,
  type MeldWorkflowSnapshot,
  type MeldWorkflowTask,
  type ModelSelection,
  type ProviderInstanceConfig,
  type ThreadId,
} from "@t3tools/contracts";

export const MELD_ROLE_ORDER = [
  "architect",
  "code_mapper",
  "worker",
  "qa_verifier",
  "reviewer",
  "repair",
] as const satisfies readonly MeldWorkflowRole[];

export const MELD_ROLE_LABELS: Record<MeldWorkflowRole, string> = {
  architect: "Planner",
  code_mapper: "Mapper",
  worker: "Worker",
  reviewer: "Reviewer",
  docs_researcher: "Docs",
  qa_verifier: "Verifier",
  repair: "Repair",
};

export const MELD_MODEL_TIER_LABELS: Record<MeldWorkflowModelTier, string> = {
  frontier: "Frontier",
  balanced: "Balanced",
  economy: "Economy",
};

export const MELD_MODEL_GUIDANCE = [
  {
    tier: "frontier",
    label: "Planning and final review",
    models: "Codex configured frontier / Claude Opus 4.8 or Fable 5 if entitled / Grok 4.3",
    useFor: "architecture, task graph decomposition, difficult review, acceptance decisions",
    cost: "highest",
  },
  {
    tier: "balanced",
    label: "Verification and docs-sensitive work",
    models: "Claude Sonnet 5 or Sonnet 4.x / Codex default / strong OpenCode provider model",
    useFor: "QA, API docs checks, moderate refactors, reviewer repair loops",
    cost: "medium",
  },
  {
    tier: "economy",
    label: "Parallel implementation",
    models:
      "grok-build-0.1 / Claude Haiku / OpenCode local models via Ollama, LM Studio, llama.cpp",
    useFor: "bounded worker tasks, repetitive edits, narrow file-local changes, nested Meld calls",
    cost: "lowest",
  },
] as const;

export function roleConfigForDisplay(settings: MeldSettings, role: MeldWorkflowRole) {
  const definition = MELD_AGENT_ROLE_DEFINITIONS[role];
  const configured = settings.workflow.roles[role];
  return {
    enabled: configured?.enabled ?? true,
    modelTier: configured?.modelTier ?? definition.defaultModelTier,
    sandboxMode: configured?.sandboxMode ?? definition.sandboxMode,
    approvalPolicy: configured?.approvalPolicy ?? definition.approvalPolicy,
    maxParallel:
      configured?.maxParallel ?? (role === "worker" ? settings.workflow.maxParallelWorkers : 1),
    providerAllowlist: configured?.providerAllowlist ?? [],
    providerDenylist: configured?.providerDenylist ?? [],
    invocationInstructions: configured?.invocationInstructions || definition.invocationInstructions,
  };
}

export function buildMeldKickoffPrompt(input: {
  readonly goal: string;
  readonly settings: MeldSettings;
}): string {
  const enabledRoles = MELD_ROLE_ORDER.filter(
    (role) => roleConfigForDisplay(input.settings, role).enabled,
  );
  const roleLines = enabledRoles.map((role) => {
    const config = roleConfigForDisplay(input.settings, role);
    return `- ${MELD_ROLE_LABELS[role]} (${role}): ${config.modelTier} tier, ${config.sandboxMode}, ${config.approvalPolicy}`;
  });

  return [
    "Start a Meld multi-agent workflow.",
    "",
    "User goal:",
    input.goal.trim(),
    "",
    "Workflow policy:",
    `- Mode: ${input.settings.workflow.mode}`,
    `- Routing: ${input.settings.routingPolicy}`,
    `- Quota policy: ${input.settings.quotaPolicy}`,
    `- Max parallel workers: ${input.settings.workflow.maxParallelWorkers}`,
    `- Warn at ${Math.round(input.settings.workflow.quotaWarnRemainingFraction * 100)}% remaining; hard-route at ${Math.round(input.settings.workflow.quotaHardRouteRemainingFraction * 100)}% remaining`,
    `- Repair loop: ${input.settings.workflow.allowRepair ? "enabled" : "disabled"}`,
    "",
    "Roles:",
    ...roleLines,
    "",
    "Expected execution:",
    "1. Use a frontier planner to map the repo and propose a task graph.",
    "2. Wait for approval in guided mode before implementation.",
    "3. Assign bounded tasks to cheaper capable workers where possible.",
    "4. When a worker needs extra confidence, it may call Meld internally for a smaller multi-model decision.",
    "5. Use handoff packets when routing between providers or accounts.",
    "6. Verify with the configured verifier and run one repair loop if enabled.",
    "7. Finish with a frontier reviewer that returns pass/fail findings.",
  ].join("\n");
}

export function buildPreviewMeldWorkflowSnapshot(input: {
  readonly goal: string;
  readonly settings: MeldSettings;
  readonly providerInstances: Readonly<Record<string, ProviderInstanceConfig>>;
  readonly now?: string;
}): MeldWorkflowSnapshot {
  const now = input.now ?? new Date().toISOString();
  const goal = input.goal.trim() || "Describe the project you want Meld to build.";
  const plannerSelection = selectPreviewModel(input, "architect");
  const mapperSelection = selectPreviewModel(input, "code_mapper");
  const workerSelection = selectPreviewModel(input, "worker");
  const verifierSelection = selectPreviewModel(input, "qa_verifier");
  const reviewerSelection = selectPreviewModel(input, "reviewer");

  const tasks: MeldWorkflowTask[] = [
    previewTask({
      id: "architect-plan",
      role: "architect",
      title: "Frontier plan",
      instructions: "Map the repo, produce the plan, and define acceptance checks.",
      status: "running",
      modelSelection: plannerSelection,
      summary: "Creates the task graph and approval packet.",
    }),
    previewTask({
      id: "code-map",
      role: "code_mapper",
      title: "Repo map",
      instructions: "Find files, ownership boundaries, and likely integration risks.",
      status: "queued",
      dependsOn: ["architect-plan"],
      modelSelection: mapperSelection,
      summary: "Read-only scan feeds workers with file evidence.",
    }),
    previewTask({
      id: "worker-1",
      role: "worker",
      title: "Worker lane A",
      instructions: "Implement one bounded task from the accepted plan.",
      status: "queued",
      dependsOn: ["code-map"],
      modelSelection: workerSelection,
      summary: "Cheaper capable model edits scoped files and can call Meld for local decisions.",
    }),
    previewTask({
      id: "worker-2",
      role: "worker",
      title: "Worker lane B",
      instructions: "Implement another independent task when dependencies permit.",
      status: input.settings.workflow.maxParallelWorkers > 1 ? "queued" : "blocked",
      dependsOn: ["code-map"],
      modelSelection: workerSelection,
      summary:
        input.settings.workflow.maxParallelWorkers > 1
          ? "Runs in parallel when the plan splits cleanly."
          : "Waiting because max parallel workers is 1.",
    }),
    previewTask({
      id: "verify",
      role: "qa_verifier",
      title: "Verification",
      instructions: "Run targeted checks and capture failures.",
      status: "queued",
      dependsOn: ["worker-1", "worker-2"],
      modelSelection: verifierSelection,
      summary: "Turns checks into receipts and repair instructions.",
    }),
    previewTask({
      id: "final-review",
      role: "reviewer",
      title: "Frontier review",
      instructions: "Review final diff against plan, checks, and worker summaries.",
      status: "queued",
      dependsOn: ["verify"],
      modelSelection: reviewerSelection,
      summary: "Pass/fail gate before the workflow is accepted.",
    }),
  ];

  if (input.settings.workflow.allowRepair) {
    tasks.push(
      previewTask({
        id: "repair",
        role: "repair",
        title: "Repair loop",
        instructions: "Fix only reviewer/verifier findings once.",
        status: "queued",
        dependsOn: ["final-review"],
        modelSelection: selectPreviewModel(input, "repair"),
        summary: "Runs only when review fails or verifier reports breakage.",
      }),
    );
  }

  return {
    id: "preview",
    rootThreadId: "preview-thread" as ThreadId,
    goal,
    mode: input.settings.workflow.mode,
    status: input.settings.workflow.mode === "guided" ? "awaiting_approval" : "planning",
    tasks,
    createdAt: now,
    updatedAt: now,
  };
}

function previewTask(
  input: Omit<MeldWorkflowTask, "changedFiles" | "checksRun" | "knownFailures" | "dependsOn"> & {
    readonly dependsOn?: MeldWorkflowTask["dependsOn"];
  },
): MeldWorkflowTask {
  return {
    dependsOn: [],
    changedFiles: [],
    checksRun: [],
    knownFailures: [],
    ...input,
  };
}

function selectPreviewModel(
  input: {
    readonly settings: MeldSettings;
    readonly providerInstances: Readonly<Record<string, ProviderInstanceConfig>>;
  },
  role: MeldWorkflowRole,
): ModelSelection | undefined {
  const roleConfig = roleConfigForDisplay(input.settings, role);
  const allowed = new Set(roleConfig.providerAllowlist);
  const denied = new Set(roleConfig.providerDenylist);
  const preferred = Object.entries(input.providerInstances).find(([instanceId, instance]) => {
    const instanceKey = ProviderInstanceId.make(instanceId);
    if (instance.enabled === false) return false;
    if (allowed.size > 0 && !allowed.has(instanceKey)) return false;
    if (denied.has(instanceKey)) return false;
    if (roleConfig.modelTier === "frontier") {
      return instance.driver === "codex" || instance.driver === "claudeAgent";
    }
    if (roleConfig.modelTier === "balanced") {
      return (
        instance.driver === "claudeAgent" ||
        instance.driver === "opencode" ||
        instance.driver === "codex"
      );
    }
    return true;
  });
  const [instanceId, instance] = preferred ?? Object.entries(input.providerInstances)[0] ?? [];
  if (!instanceId || !instance) return undefined;
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    model: defaultPreviewModelForDriver(instance.driver, roleConfig.modelTier),
  };
}

function defaultPreviewModelForDriver(
  driver: ProviderInstanceConfig["driver"],
  tier: MeldWorkflowModelTier,
): string {
  if (driver === "codex") return tier === "frontier" ? "codex-frontier" : "codex-economy";
  if (driver === "claudeAgent")
    return tier === "frontier" ? "opus" : tier === "balanced" ? "sonnet" : "haiku";
  if (driver === "grok") return tier === "frontier" ? "grok-4.3" : "grok-build-0.1";
  if (driver === "opencode") return tier === "frontier" ? "provider-best" : "provider-economy";
  if (driver === "cursor") return "auto";
  return "auto";
}
