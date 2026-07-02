import {
  DEFAULT_MODEL_BY_PROVIDER,
  MELD_AGENT_ROLE_DEFINITIONS,
  type MeldWorkflowHandoffPacket,
  type MeldWorkflowRole,
  type MeldSettings,
  type ModelSelection,
  type ProviderDriverKind,
  type ProviderInstanceId,
} from "@t3tools/contracts";

export type MeldTaskImportance = "low" | "normal" | "high" | "critical";

export interface MeldQuotaWindow {
  readonly window: "5h" | "24h" | "7d" | "unknown";
  readonly used?: number | undefined;
  readonly limit?: number | undefined;
  readonly remaining?: number | undefined;
  readonly resetAt?: string | undefined;
  readonly confidence: "exact" | "observed" | "manual" | "inferred" | "unknown";
  readonly source: string;
}

export interface MeldQuotaState {
  readonly windows: ReadonlyArray<MeldQuotaWindow>;
  readonly cooldownUntil?: string | undefined;
  readonly confidence: "exact" | "observed" | "manual" | "inferred" | "unknown";
  readonly source: string;
}

export interface MeldRoutingCandidate {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly displayName?: string | undefined;
  readonly enabled: boolean;
  readonly hasActiveSession: boolean;
  readonly modelSelection: ModelSelection;
  readonly quotaState?: MeldQuotaState | undefined;
  readonly priority?: number | undefined;
}

export interface MeldSkippedCandidate {
  readonly instanceId: ProviderInstanceId;
  readonly reason: string;
}

export interface MeldScoredCandidate {
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly model: string;
  readonly score: number;
  readonly quotaPressure: number;
  readonly reasons: ReadonlyArray<string>;
}

export interface MeldRoutingDecision {
  readonly selected: MeldRoutingCandidate;
  readonly requested?: ModelSelection | undefined;
  readonly taskImportance: MeldTaskImportance;
  readonly rerouted: boolean;
  readonly reasons: ReadonlyArray<string>;
  readonly candidates: ReadonlyArray<MeldScoredCandidate>;
  readonly skipped: ReadonlyArray<MeldSkippedCandidate>;
}

export type MeldQuotaRisk = "ok" | "warn" | "hard-route";

const DRIVER_QUALITY: Partial<Record<string, number>> = {
  codex: 0.92,
  claudeAgent: 0.9,
  cursor: 0.82,
  grok: 0.78,
  opencode: 0.72,
};

const DRIVER_COST: Partial<Record<string, number>> = {
  codex: 0.72,
  claudeAgent: 0.78,
  cursor: 0.48,
  grok: 0.52,
  opencode: 0.38,
};

export function classifyMeldTaskImportance(input: {
  readonly text?: string | undefined;
  readonly attachmentCount?: number | undefined;
}): MeldTaskImportance {
  const text = (input.text ?? "").toLowerCase();
  if (
    /\b(prod|production|deploy|security|auth|oauth|payment|billing|migration|database|data loss|secret|credential|token|incident|outage)\b/.test(
      text,
    )
  ) {
    return "critical";
  }
  if (/\b(refactor|backend|api|bug|fix|failing|traceback|crash|test|types?|review)\b/.test(text)) {
    return "high";
  }
  if (/\b(format|rename|copy|summari[sz]e|explain|list|small|typo)\b/.test(text)) {
    return input.attachmentCount ? "normal" : "low";
  }
  return "normal";
}

export function decideMeldRoute(input: {
  readonly settings: MeldSettings;
  readonly requested?: ModelSelection | undefined;
  readonly currentInstanceId: ProviderInstanceId;
  readonly candidates: ReadonlyArray<MeldRoutingCandidate>;
  readonly taskText?: string | undefined;
  readonly attachmentCount?: number | undefined;
}): MeldRoutingDecision | undefined {
  if (!input.settings.smartMode) return undefined;
  const taskImportance = classifyMeldTaskImportance({
    text: input.taskText,
    attachmentCount: input.attachmentCount,
  });
  const skipped: MeldSkippedCandidate[] = [];
  const eligible = input.candidates.filter((candidate) => {
    if (!candidate.enabled) {
      skipped.push({ instanceId: candidate.instanceId, reason: "disabled" });
      return false;
    }
    if (!candidate.hasActiveSession) {
      skipped.push({ instanceId: candidate.instanceId, reason: "no-active-session" });
      return false;
    }
    if (isPinnedSelection(input.requested, candidate.instanceId)) {
      return candidate.instanceId === input.requested?.instanceId;
    }
    return true;
  });
  if (eligible.length === 0) return undefined;

  const scored = eligible
    .map((candidate) =>
      scoreCandidate(candidate, {
        currentInstanceId: input.currentInstanceId,
        settings: input.settings,
        taskImportance,
      }),
    )
    .sort((left, right) => right.score - left.score);
  const best = eligible.find((candidate) => candidate.instanceId === scored[0]?.instanceId);
  if (!best) return undefined;
  const current = eligible.find((candidate) => candidate.instanceId === input.currentInstanceId);
  const currentScore = scored.find((candidate) => candidate.instanceId === input.currentInstanceId);
  const shouldKeepCurrent =
    input.settings.routingPolicy !== "cost_saver" &&
    current !== undefined &&
    currentScore !== undefined &&
    currentScore.score >= scored[0]!.score - 0.05 &&
    quotaPressure(current.quotaState, input.settings.quotaPolicy) < 0.9;
  const selected = shouldKeepCurrent ? current : best;
  const selectedScore = scored.find((candidate) => candidate.instanceId === selected.instanceId);

  return {
    selected,
    requested: input.requested,
    taskImportance,
    rerouted: selected.instanceId !== input.currentInstanceId,
    reasons: selectedScore?.reasons ?? ["meld-smart-mode"],
    candidates: scored,
    skipped,
  };
}

export function decideMeldRoleRoute(input: {
  readonly settings: MeldSettings;
  readonly role: MeldWorkflowRole;
  readonly requested?: ModelSelection | undefined;
  readonly currentInstanceId: ProviderInstanceId;
  readonly candidates: ReadonlyArray<MeldRoutingCandidate>;
  readonly taskText?: string | undefined;
  readonly attachmentCount?: number | undefined;
}): MeldRoutingDecision | undefined {
  const roleConfig = input.settings.workflow.roles[input.role];
  if (roleConfig?.enabled === false) return undefined;
  const allowlist = new Set(roleConfig?.providerAllowlist ?? []);
  const denylist = new Set(roleConfig?.providerDenylist ?? []);
  const filteredCandidates = input.candidates.filter((candidate) => {
    if (allowlist.size > 0 && !allowlist.has(candidate.instanceId)) return false;
    if (denylist.has(candidate.instanceId)) return false;
    return true;
  });
  return decideMeldRoute({
    settings: {
      ...input.settings,
      routingPolicy: routingPolicyForRole(input.role, roleConfig?.modelTier),
    },
    requested: input.requested,
    currentInstanceId: input.currentInstanceId,
    candidates: filteredCandidates,
    taskText: input.taskText,
    attachmentCount: input.attachmentCount,
  });
}

export function normalizeProviderRateLimits(raw: unknown): MeldQuotaState | undefined {
  if (!isRecord(raw)) return undefined;
  const windows: MeldQuotaWindow[] = [];

  const windowList = Array.isArray(raw.windows)
    ? raw.windows
    : Array.isArray(raw.limits)
      ? raw.limits
      : Array.isArray(raw.rateLimits)
        ? raw.rateLimits
        : [];
  for (const item of windowList) {
    if (!isRecord(item)) continue;
    const normalized = normalizeQuotaWindow(item, "manual");
    if (normalized) windows.push(normalized);
  }

  const usage = isRecord(raw.usage) ? raw.usage : raw;
  for (const key of ["primary", "secondary", "tertiary"] as const) {
    const item = usage[key];
    if (!isRecord(item)) continue;
    const window = normalizeCodexBarWindow(item);
    if (window) windows.push(window);
  }

  const directWindow = normalizeQuotaWindow(raw, "manual");
  if (windows.length === 0 && directWindow) windows.push(directWindow);
  const cooldownUntil = stringValue(raw.cooldownUntil) ?? stringValue(raw.cooldown_until);
  if (windows.length === 0 && cooldownUntil === undefined) return undefined;
  return {
    windows,
    cooldownUntil,
    confidence: confidenceValue(raw.confidence),
    source: stringValue(raw.source) ?? "provider",
  };
}

export function meldRemainingQuotaFraction(state: MeldQuotaState | undefined): number | undefined {
  if (!state) return undefined;
  const fractions = state.windows
    .map(remainingFraction)
    .filter((value): value is number => value !== undefined);
  return fractions.length === 0 ? undefined : Math.min(...fractions);
}

export function classifyMeldQuotaRisk(input: {
  readonly state?: MeldQuotaState | undefined;
  readonly settings: MeldSettings;
}): MeldQuotaRisk {
  const remaining = meldRemainingQuotaFraction(input.state);
  if (remaining === undefined) return "ok";
  const hardRoute = input.settings.workflow.quotaHardRouteRemainingFraction;
  const warn = input.settings.workflow.quotaWarnRemainingFraction;
  if (remaining <= hardRoute) return "hard-route";
  if (remaining <= warn) return "warn";
  return "ok";
}

export function buildMeldHandoffPacket(input: {
  readonly originalGoal: string;
  readonly acceptedPlanMarkdown: string;
  readonly currentTask: string;
  readonly priorAgentSummary?: string | undefined;
  readonly changedFiles?: ReadonlyArray<string> | undefined;
  readonly checksRun?: ReadonlyArray<string> | undefined;
  readonly knownFailures?: ReadonlyArray<string> | undefined;
  readonly selectedModel: ModelSelection;
  readonly fromProviderInstanceId?: ProviderInstanceId | undefined;
  readonly toProviderInstanceId: ProviderInstanceId;
  readonly role: MeldWorkflowRole;
}): MeldWorkflowHandoffPacket {
  const roleDefinition = MELD_AGENT_ROLE_DEFINITIONS[input.role];
  return {
    originalGoal: input.originalGoal,
    acceptedPlanMarkdown: input.acceptedPlanMarkdown,
    currentTask: input.currentTask,
    priorAgentSummary: input.priorAgentSummary?.trim() || "No prior agent summary was reported.",
    changedFiles: Array.from(input.changedFiles ?? []),
    checksRun: Array.from(input.checksRun ?? []),
    knownFailures: Array.from(input.knownFailures ?? []),
    continuationInstructions: [
      roleDefinition.invocationInstructions,
      "Continue from this handoff packet. Preserve the accepted plan, avoid repeating completed work, and report changed files, checks, failures, and next steps.",
    ].join("\n\n"),
    selectedModel: input.selectedModel,
    ...(input.fromProviderInstanceId !== undefined
      ? { fromProviderInstanceId: input.fromProviderInstanceId }
      : {}),
    toProviderInstanceId: input.toProviderInstanceId,
  };
}

function scoreCandidate(
  candidate: MeldRoutingCandidate,
  input: {
    readonly currentInstanceId: ProviderInstanceId;
    readonly settings: MeldSettings;
    readonly taskImportance: MeldTaskImportance;
  },
): MeldScoredCandidate {
  const driverKey = String(candidate.driverKind);
  const quality = DRIVER_QUALITY[driverKey] ?? 0.65;
  const cost = DRIVER_COST[driverKey] ?? 0.55;
  const pressure = quotaPressure(candidate.quotaState, input.settings.quotaPolicy);
  const priority =
    candidate.priority ??
    input.settings.providerOverrides[candidate.instanceId]?.priority ??
    0;
  const continuityBonus =
    input.taskImportance === "critical" ? 0.01 : input.taskImportance === "high" ? 0.04 : 0.08;
  const currentBonus = candidate.instanceId === input.currentInstanceId ? continuityBonus : 0;
  const importanceQualityWeight =
    input.taskImportance === "critical" ? 0.62 : input.taskImportance === "high" ? 0.48 : 0.28;
  const policyCostWeight =
    input.settings.routingPolicy === "cost_saver"
      ? 0.42
      : input.settings.routingPolicy === "quality_first"
        ? 0.12
        : 0.26;
  const score =
    priority +
    currentBonus +
    quality * importanceQualityWeight +
    (1 - cost) * policyCostWeight +
    (1 - pressure) * 0.34;
  const reasons = [
    `quality=${quality.toFixed(2)}`,
    `cost=${cost.toFixed(2)}`,
    `quota_pressure=${pressure.toFixed(2)}`,
    `importance=${input.taskImportance}`,
  ];
  if (currentBonus > 0) reasons.push("continuation-compatible");
  if (priority !== 0) reasons.push(`priority=${priority}`);
  return {
    instanceId: candidate.instanceId,
    driverKind: candidate.driverKind,
    model: candidate.modelSelection.model,
    score: Number(score.toFixed(4)),
    quotaPressure: Number(pressure.toFixed(4)),
    reasons,
  };
}

function routingPolicyForRole(
  role: MeldWorkflowRole,
  modelTier: "balanced" | "economy" | "frontier" | undefined,
): MeldSettings["routingPolicy"] {
  if (modelTier === "frontier") return "quality_first";
  if (modelTier === "economy") return "cost_saver";
  if (modelTier === "balanced") return "balanced";
  switch (role) {
    case "architect":
    case "reviewer":
      return "quality_first";
    case "docs_researcher":
    case "qa_verifier":
    case "repair":
      return "balanced";
    case "code_mapper":
    case "worker":
    default:
      return "cost_saver";
  }
}

function isPinnedSelection(
  selection: ModelSelection | undefined,
  instanceId: ProviderInstanceId,
): boolean {
  if (selection?.instanceId !== instanceId) return false;
  return (selection.options ?? []).some((option) => {
    const id = "id" in option ? String(option.id) : "";
    const value = "value" in option ? String(option.value) : "";
    return id === "meld.pinProvider" || value === "meld.pinProvider";
  });
}

export function candidateModelSelection(input: {
  readonly requested?: ModelSelection | undefined;
  readonly candidateInstanceId: ProviderInstanceId;
  readonly candidateDriverKind: ProviderDriverKind;
  readonly currentDriverKind: ProviderDriverKind;
}): ModelSelection {
  if (
    input.requested !== undefined &&
    input.candidateDriverKind === input.currentDriverKind
  ) {
    return { ...input.requested, instanceId: input.candidateInstanceId };
  }
  return {
    instanceId: input.candidateInstanceId,
    model: DEFAULT_MODEL_BY_PROVIDER[input.candidateDriverKind] ?? "auto",
  };
}

function quotaPressure(
  state: MeldQuotaState | undefined,
  policy: MeldSettings["quotaPolicy"],
): number {
  if (policy === "manual") return 0;
  if (!state) return 0.1;
  if (isFuture(state.cooldownUntil)) return 1;
  const fractions = state.windows
    .map(remainingFraction)
    .filter((value): value is number => value !== undefined);
  if (fractions.length === 0) return 0.1;
  const remaining = Math.min(...fractions);
  const reserve = policy === "use_available" ? 0.05 : 0.15;
  if (remaining <= 0) return 1;
  if (remaining <= reserve) return 0.94;
  return Math.max(0, Math.min(0.85, 1 - remaining));
}

function remainingFraction(window: MeldQuotaWindow): number | undefined {
  if (window.limit === undefined || window.limit <= 0) return undefined;
  if (window.remaining !== undefined) return clamp(window.remaining / window.limit);
  if (window.used !== undefined) return clamp(1 - window.used / window.limit);
  return undefined;
}

function normalizeQuotaWindow(
  raw: Record<string, unknown>,
  fallbackSource: string,
): MeldQuotaWindow | undefined {
  const used = numberValue(raw.used ?? raw.usedPercent ?? raw.used_percent);
  const limit =
    numberValue(raw.limit) ??
    (raw.usedPercent !== undefined || raw.used_percent !== undefined ? 100 : undefined);
  const remaining =
    numberValue(raw.remaining) ??
    (limit !== undefined && used !== undefined ? Math.max(0, limit - used) : undefined);
  if (used === undefined && limit === undefined && remaining === undefined) return undefined;
  return {
    window: windowFromRaw(raw.window ?? raw.windowMinutes ?? raw.window_minutes),
    used,
    limit,
    remaining,
    resetAt: stringValue(raw.resetAt) ?? stringValue(raw.resetsAt) ?? stringValue(raw.reset_at),
    confidence: confidenceValue(raw.confidence),
    source: stringValue(raw.source) ?? fallbackSource,
  };
}

function normalizeCodexBarWindow(raw: Record<string, unknown>): MeldQuotaWindow | undefined {
  const usedPercent = numberValue(raw.usedPercent);
  if (usedPercent === undefined) return undefined;
  return {
    window: windowFromRaw(raw.windowMinutes),
    used: usedPercent,
    limit: 100,
    remaining: Math.max(0, 100 - usedPercent),
    resetAt: stringValue(raw.resetsAt),
    confidence: "exact",
    source: "codexbar",
  };
}

function windowFromRaw(value: unknown): MeldQuotaWindow["window"] {
  if (typeof value === "string") {
    const normalized = value.toLowerCase();
    if (normalized === "5h" || normalized === "session" || normalized === "five_hour") return "5h";
    if (normalized === "24h" || normalized === "daily") return "24h";
    if (normalized === "7d" || normalized === "weekly") return "7d";
  }
  const minutes = numberValue(value);
  if (minutes === 300) return "5h";
  if (minutes === 1_440) return "24h";
  if (minutes === 10_080) return "7d";
  return "unknown";
}

function confidenceValue(value: unknown): MeldQuotaWindow["confidence"] {
  return value === "exact" ||
    value === "observed" ||
    value === "manual" ||
    value === "inferred" ||
    value === "unknown"
    ? value
    : "unknown";
}

function isFuture(value: string | undefined): boolean {
  return value !== undefined && value.trim().length > 0;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || value.trim().length === 0) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
