import {
  CheckCircle2Icon,
  CircleDashedIcon,
  CircleIcon,
  CircleXIcon,
  Clock3Icon,
  GitMergeIcon,
  NetworkIcon,
} from "lucide-react";
import type { MeldWorkflowSnapshot } from "@t3tools/contracts";
import { cn } from "../../lib/utils";
import {
  buildMeldWorkflowBoardItems,
  getMeldWorkflowBoardSummary,
  type MeldWorkflowBoardTone,
} from "./MeldWorkflowBoard.logic";
import { MELD_ROLE_LABELS } from "./MeldWorkflowExperience.logic";

const TONE_CLASS: Record<MeldWorkflowBoardTone, string> = {
  neutral: "border-border/60 bg-muted/20 text-muted-foreground",
  active: "border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  success: "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  warning: "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
};

export function MeldWorkflowBoard({ snapshot }: { readonly snapshot: MeldWorkflowSnapshot }) {
  const items = buildMeldWorkflowBoardItems(snapshot);
  const planner = items.filter((item) => item.role === "architect");
  const mappers = items.filter(
    (item) => item.role === "code_mapper" || item.role === "docs_researcher",
  );
  const workers = items.filter((item) => item.role === "worker");
  const verifiers = items.filter((item) => item.role === "qa_verifier");
  const reviewers = items.filter((item) => item.role === "reviewer" || item.role === "repair");
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <NetworkIcon className="size-4 text-foreground/70" />
            <h2 className="truncate text-sm font-semibold text-foreground">Meld workflow</h2>
          </div>
          <p className="truncate text-xs text-muted-foreground">{snapshot.goal}</p>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">
          {getMeldWorkflowBoardSummary(snapshot)}
        </span>
      </div>

      <div className="grid gap-2 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.2fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] xl:items-stretch">
        <WorkflowLane title="Plan" items={planner} />
        <GraphArrow />
        <WorkflowLane title="Map" items={mappers} />
        <GraphArrow />
        <WorkflowLane title="Build" items={workers} emphasize />
        <GraphArrow />
        <WorkflowLane title="Verify" items={[...verifiers, ...reviewers]} />
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <WorkflowNode key={item.id} item={item} compact />
        ))}
      </div>
    </section>
  );
}

function WorkflowLane({
  title,
  items,
  emphasize = false,
}: {
  readonly title: string;
  readonly items: ReturnType<typeof buildMeldWorkflowBoardItems>;
  readonly emphasize?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-md border border-border/70 bg-background p-2",
        emphasize && "border-primary/30 bg-primary/5",
      )}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-semibold uppercase text-muted-foreground">{title}</span>
        <span className="font-mono text-[10px] text-muted-foreground/70">{items.length}</span>
      </div>
      <div className="grid flex-1 gap-2">
        {items.length > 0 ? (
          items.map((item) => <WorkflowNode key={item.id} item={item} />)
        ) : (
          <div className="grid min-h-20 place-items-center rounded-md border border-dashed border-border/70 text-xs text-muted-foreground">
            Waiting
          </div>
        )}
      </div>
    </div>
  );
}

function WorkflowNode({
  item,
  compact = false,
}: {
  readonly item: ReturnType<typeof buildMeldWorkflowBoardItems>[number];
  readonly compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-md border px-3 py-2 transition-colors",
        TONE_CLASS[item.tone],
        compact ? "min-h-20" : "min-h-24",
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <WorkflowStatusIcon tone={item.tone} />
        <span className="min-w-0 truncate text-xs font-medium">
          {compact ? item.label : `${MELD_ROLE_LABELS[item.role]} · ${item.status}`}
        </span>
      </div>
      {!compact ? (
        <p className="mt-1 truncate text-xs font-semibold">{item.label.split(" · ")[1]}</p>
      ) : null}
      <p className="mt-1 line-clamp-2 text-xs opacity-80">{item.detail}</p>
      {item.modelLabel ? (
        <p className="mt-2 truncate font-mono text-[11px] opacity-70">{item.modelLabel}</p>
      ) : null}
    </div>
  );
}

function GraphArrow() {
  return (
    <div className="hidden items-center justify-center px-1 text-muted-foreground/60 xl:flex">
      <GitMergeIcon className="size-4 rotate-90" />
    </div>
  );
}

function WorkflowStatusIcon({ tone }: { readonly tone: MeldWorkflowBoardTone }) {
  const className = "size-3.5 shrink-0";
  switch (tone) {
    case "success":
      return <CheckCircle2Icon className={className} />;
    case "active":
      return <Clock3Icon className={className} />;
    case "warning":
      return <CircleDashedIcon className={className} />;
    case "danger":
      return <CircleXIcon className={className} />;
    case "neutral":
    default:
      return <CircleIcon className={className} />;
  }
}
