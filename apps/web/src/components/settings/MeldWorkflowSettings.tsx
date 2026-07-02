import { GitBranchIcon, NetworkIcon, RouteIcon, UsersIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import type {
  MeldSettings,
  MeldWorkflowMode,
  MeldWorkflowModelTier,
  MeldWorkflowRole,
  ProviderApprovalPolicy,
  ProviderInstanceConfig,
  ProviderSandboxMode,
} from "@t3tools/contracts";
import { ProviderInstanceId } from "@t3tools/contracts";

import { usePrimarySettings, useUpdatePrimarySettings } from "../../hooks/useSettings";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import {
  MELD_MODEL_GUIDANCE,
  MELD_MODEL_TIER_LABELS,
  MELD_ROLE_LABELS,
  MELD_ROLE_ORDER,
  roleConfigForDisplay,
} from "../meld/MeldWorkflowExperience.logic";
import { getDriverOption } from "./providerDriverMeta";

const MODE_LABELS: Record<MeldWorkflowMode, string> = {
  guided: "Guided",
  auto: "Auto",
  manual: "Manual",
};

const TIER_OPTIONS = [
  "frontier",
  "balanced",
  "economy",
] as const satisfies readonly MeldWorkflowModelTier[];
const SANDBOX_OPTIONS = [
  "read-only",
  "workspace-write",
  "danger-full-access",
] as const satisfies readonly ProviderSandboxMode[];
const APPROVAL_OPTIONS = [
  "never",
  "on-request",
  "on-failure",
  "untrusted",
] as const satisfies readonly ProviderApprovalPolicy[];

export function MeldWorkflowSettingsPanel() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const meld = settings.meld;
  const providerInstances = settings.providerInstances ?? {};

  const updateMeld = (patch: Partial<MeldSettings>) => {
    updateSettings({ meld: { ...meld, ...patch } });
  };

  const updateWorkflow = (patch: Partial<MeldSettings["workflow"]>) => {
    updateMeld({ workflow: { ...meld.workflow, ...patch } });
  };

  const updateRole = (
    role: MeldWorkflowRole,
    patch: Partial<MeldSettings["workflow"]["roles"][string]>,
  ) => {
    const current = roleConfigForDisplay(meld, role);
    updateWorkflow({
      roles: {
        ...meld.workflow.roles,
        [role]: {
          ...current,
          ...patch,
        },
      },
    });
  };

  return (
    <SettingsPageContainer>
      <SettingsSection title="Meld Workflow">
        <SettingsRow
          title="Smart routing"
          description="Let Meld choose between configured provider instances using role, cost, quality, and quota context."
          control={
            <Switch
              checked={meld.smartMode}
              onCheckedChange={(smartMode) => updateMeld({ smartMode })}
            />
          }
        />
        <SettingsRow
          title="Workflow mode"
          description="Guided proposes a plan first. Auto starts workers after planning. Manual only prepares the workflow prompt."
          control={
            <CompactSelect
              value={meld.workflow.mode}
              options={["guided", "auto", "manual"]}
              labelFor={(value) => MODE_LABELS[value as MeldWorkflowMode]}
              onChange={(value) => updateWorkflow({ mode: value as MeldWorkflowMode })}
            />
          }
        />
        <SettingsRow
          title="Routing policy"
          description="Balanced is the default. Quality first favors planner/reviewer strength; cost saver favors worker economy."
          control={
            <CompactSelect
              value={meld.routingPolicy}
              options={["balanced", "quality_first", "cost_saver"]}
              labelFor={(value) => labelize(value)}
              onChange={(value) =>
                updateMeld({ routingPolicy: value as MeldSettings["routingPolicy"] })
              }
            />
          }
        />
        <SettingsRow
          title="Worker concurrency"
          description="Maximum number of implementation workers running at once. Depth remains capped at 1."
          control={
            <NumberInput
              value={meld.workflow.maxParallelWorkers}
              min={1}
              max={12}
              onCommit={(maxParallelWorkers) => updateWorkflow({ maxParallelWorkers })}
            />
          }
        />
        <SettingsRow
          title="Quota rescue"
          description="Warn when quota drops near the warning threshold; hard-route before the provider is exhausted."
          control={
            <div className="grid w-52 grid-cols-2 gap-2">
              <PercentInput
                label="Warn"
                value={meld.workflow.quotaWarnRemainingFraction}
                onCommit={(quotaWarnRemainingFraction) =>
                  updateWorkflow({ quotaWarnRemainingFraction })
                }
              />
              <PercentInput
                label="Route"
                value={meld.workflow.quotaHardRouteRemainingFraction}
                onCommit={(quotaHardRouteRemainingFraction) =>
                  updateWorkflow({ quotaHardRouteRemainingFraction })
                }
              />
            </div>
          }
        />
        <SettingsRow
          title="Repair loop"
          description="Run one focused repair worker when verification or final review fails."
          control={
            <Switch
              checked={meld.workflow.allowRepair}
              onCheckedChange={(allowRepair) => updateWorkflow({ allowRepair })}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="Agent Roles">
        <div className="grid gap-2">
          {MELD_ROLE_ORDER.map((role) => (
            <RoleConfigRow
              key={role}
              role={role}
              settings={meld}
              providerInstances={providerInstances}
              onChange={(patch) => updateRole(role, patch)}
            />
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Model Guidance">
        <div className="grid gap-2 lg:grid-cols-3">
          {MELD_MODEL_GUIDANCE.map((item) => (
            <div
              key={item.tier}
              className="rounded-md border border-border/70 bg-background px-3 py-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">{item.label}</span>
                <Badge variant={item.cost === "highest" ? "warning" : "outline"} size="sm">
                  {item.cost}
                </Badge>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{item.useFor}</p>
              <p className="mt-2 font-mono text-[11px] leading-5 text-muted-foreground/80">
                {item.models}
              </p>
            </div>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Multiple Accounts">
        <div className="grid gap-3 rounded-md border border-border/70 bg-muted/20 p-3 text-xs leading-5 text-muted-foreground">
          <div className="grid gap-2 sm:grid-cols-3">
            <Hint icon={UsersIcon} title="Add an instance">
              Use Providers {"->"} Add provider instance to create entries like Codex Work and Codex
              Personal.
            </Hint>
            <Hint icon={GitBranchIcon} title="Separate auth">
              For Codex, keep shared sessions in CODEX_HOME and put account auth in Shadow home
              path.
            </Hint>
            <Hint icon={RouteIcon} title="Route by role">
              Allowlist or denylist provider instances per role so planners, workers, and reviewers
              use different accounts.
            </Hint>
          </div>
        </div>
      </SettingsSection>
    </SettingsPageContainer>
  );
}

function RoleConfigRow(props: {
  readonly role: MeldWorkflowRole;
  readonly settings: MeldSettings;
  readonly providerInstances: Readonly<Record<string, ProviderInstanceConfig>>;
  readonly onChange: (patch: Partial<MeldSettings["workflow"]["roles"][string]>) => void;
}) {
  const config = roleConfigForDisplay(props.settings, props.role);
  const allowlist = config.providerAllowlist.join(", ");

  return (
    <div className="grid gap-3 rounded-md border border-border/70 bg-background p-3 xl:grid-cols-[minmax(0,1fr)_140px_160px_160px] xl:items-start">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <Switch
            checked={config.enabled}
            onCheckedChange={(enabled) => props.onChange({ enabled })}
            aria-label={`Enable ${MELD_ROLE_LABELS[props.role]}`}
          />
          <span className="truncate text-sm font-medium text-foreground">
            {MELD_ROLE_LABELS[props.role]}
          </span>
          <Badge variant="outline" size="sm">
            {props.role}
          </Badge>
        </div>
        <Textarea
          className="mt-2"
          size="sm"
          value={config.invocationInstructions}
          onChange={(event) =>
            props.onChange({ invocationInstructions: event.currentTarget.value })
          }
          aria-label={`${MELD_ROLE_LABELS[props.role]} instructions`}
        />
      </div>
      <Field label="Tier">
        <CompactSelect
          value={config.modelTier}
          options={TIER_OPTIONS}
          labelFor={(value) => MELD_MODEL_TIER_LABELS[value as MeldWorkflowModelTier]}
          onChange={(modelTier) =>
            props.onChange({ modelTier: modelTier as MeldWorkflowModelTier })
          }
        />
      </Field>
      <Field label="Sandbox">
        <CompactSelect
          value={config.sandboxMode}
          options={SANDBOX_OPTIONS}
          labelFor={labelize}
          onChange={(sandboxMode) =>
            props.onChange({ sandboxMode: sandboxMode as ProviderSandboxMode })
          }
        />
      </Field>
      <Field label="Approval">
        <CompactSelect
          value={config.approvalPolicy}
          options={APPROVAL_OPTIONS}
          labelFor={labelize}
          onChange={(approvalPolicy) =>
            props.onChange({ approvalPolicy: approvalPolicy as ProviderApprovalPolicy })
          }
        />
      </Field>
      <div className="xl:col-span-4">
        <div className="mb-1 flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
          <NetworkIcon className="size-3.5" />
          Provider allowlist
        </div>
        <Input
          value={allowlist}
          placeholder={providerPlaceholder(props.providerInstances)}
          onChange={(event) =>
            props.onChange({
              providerAllowlist: event.currentTarget.value
                .split(",")
                .map((value) => value.trim())
                .filter(Boolean)
                .map((value) => ProviderInstanceId.make(value)),
            })
          }
        />
      </div>
    </div>
  );
}

function CompactSelect<T extends string>(props: {
  readonly value: T;
  readonly options: readonly T[];
  readonly labelFor: (value: T) => string;
  readonly onChange: (value: T) => void;
}) {
  return (
    <Select value={props.value} onValueChange={(value) => props.onChange(value as T)}>
      <SelectTrigger size="sm" className="w-full min-w-32">
        <SelectValue>{props.labelFor(props.value)}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {props.options.map((option) => (
          <SelectItem key={option} value={option}>
            {props.labelFor(option)}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

function NumberInput(props: {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onCommit: (value: number) => void;
}) {
  return (
    <Input
      type="number"
      className="w-24"
      min={props.min}
      max={props.max}
      value={props.value}
      onChange={(event) => {
        const next = Number(event.currentTarget.value);
        if (Number.isFinite(next)) {
          props.onCommit(Math.min(props.max, Math.max(props.min, Math.round(next))));
        }
      }}
    />
  );
}

function PercentInput(props: {
  readonly label: string;
  readonly value: number;
  readonly onCommit: (value: number) => void;
}) {
  return (
    <label className="grid gap-1">
      <span className="text-[11px] text-muted-foreground">{props.label}</span>
      <Input
        type="number"
        min={0}
        max={100}
        value={Math.round(props.value * 100)}
        onChange={(event) => {
          const next = Number(event.currentTarget.value);
          if (Number.isFinite(next)) {
            props.onCommit(Math.min(1, Math.max(0, next / 100)));
          }
        }}
      />
    </label>
  );
}

function Field(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-[11px] font-medium text-muted-foreground">{props.label}</span>
      {props.children}
    </label>
  );
}

function Hint(props: {
  readonly icon: ComponentType<{ className?: string }>;
  readonly title: string;
  readonly children: ReactNode;
}) {
  const Icon = props.icon;
  return (
    <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2">
      <Icon className="mt-0.5 size-4 text-foreground/70" />
      <div>
        <div className="font-medium text-foreground">{props.title}</div>
        <div>{props.children}</div>
      </div>
    </div>
  );
}

function providerPlaceholder(providerInstances: Readonly<Record<string, ProviderInstanceConfig>>) {
  const labels = Object.entries(providerInstances).map(([id, instance]) => {
    const driver = getDriverOption(instance.driver)?.label ?? instance.driver;
    return `${id} (${driver})`;
  });
  return labels.length > 0 ? labels.slice(0, 3).join(", ") : "codex, claudeAgent, opencode";
}

function labelize(value: string): string {
  return value
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ");
}
