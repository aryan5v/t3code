import {
  CheckCircle2Icon,
  CircleDashedIcon,
  CircleIcon,
  CircleXIcon,
  Clock3Icon,
} from "lucide-react";
import type { MeldWorkflowSnapshot } from "@t3tools/contracts";
import { cn } from "../../lib/utils";
import {
  buildMeldWorkflowBoardItems,
  getMeldWorkflowBoardSummary,
  type MeldWorkflowBoardTone,
} from "./MeldWorkflowBoard.logic";

const TONE_CLASS: Record<MeldWorkflowBoardTone, string> = {
  neutral: "border-border/60 bg-muted/20 text-muted-foreground",
  active: "border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  success: "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  warning: "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
};

export function MeldWorkflowBoard({ snapshot }: { readonly snapshot: MeldWorkflowSnapshot }) {
  const items = buildMeldWorkflowBoardItems(snapshot);
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-foreground">Meld workflow</h2>
          <p className="truncate text-xs text-muted-foreground">{snapshot.goal}</p>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">
          {getMeldWorkflowBoardSummary(snapshot)}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "min-w-0 rounded-md border px-3 py-2 transition-colors",
              TONE_CLASS[item.tone],
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <WorkflowStatusIcon tone={item.tone} />
              <span className="min-w-0 truncate text-xs font-medium">{item.label}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs opacity-80">{item.detail}</p>
            {item.modelLabel ? (
              <p className="mt-2 truncate font-mono text-[11px] opacity-70">{item.modelLabel}</p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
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
