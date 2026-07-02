import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, BotIcon, ClipboardIcon, Settings2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import type { ScopedProjectRef } from "@t3tools/contracts";

import { useComposerDraftStore, type DraftId } from "../../composerDraftStore";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { usePrimarySettings } from "../../hooks/useSettings";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { MeldWorkflowBoard } from "./MeldWorkflowBoard";
import {
  buildMeldKickoffPrompt,
  buildPreviewMeldWorkflowSnapshot,
} from "./MeldWorkflowExperience.logic";

const DEFAULT_GOAL =
  "Continue developing Meld Code: expose the multi-agent workflow, make provider routing visible, and keep changes small enough to review.";

export function MeldWorkflowKickoff() {
  const settings = usePrimarySettings();
  const { defaultProjectRef, handleNewThread } = useHandleNewThread();
  const [goal, setGoal] = useState(DEFAULT_GOAL);
  const snapshot = useMemo(
    () =>
      buildPreviewMeldWorkflowSnapshot({
        goal,
        settings: settings.meld,
        providerInstances: settings.providerInstances ?? {},
      }),
    [goal, settings.meld, settings.providerInstances],
  );
  const prompt = useMemo(
    () => buildMeldKickoffPrompt({ goal, settings: settings.meld }),
    [goal, settings.meld],
  );

  const prepareDraft = async () => {
    const trimmedGoal = goal.trim();
    if (!trimmedGoal) {
      toastManager.add({
        type: "error",
        title: "Goal required",
        description: "Describe the project you want Meld to plan and build.",
      });
      return;
    }
    if (!defaultProjectRef) {
      toastManager.add({
        type: "error",
        title: "No project available",
        description: "Add or select a local project before starting a Meld workflow.",
      });
      return;
    }

    const before = new Set(useComposerDraftStore.getState().listDraftThreadKeys());
    await handleNewThread(defaultProjectRef);
    const draftKey = selectPreparedDraftKey(defaultProjectRef, before);
    if (draftKey) {
      useComposerDraftStore.getState().setPrompt(draftKey as DraftId, prompt);
    }
    toastManager.add(
      stackedThreadToast({
        type: "success",
        title: "Meld workflow draft prepared",
        description: "Review the seeded workflow prompt, choose a model/provider, then send it.",
      }),
    );
  };

  const copyPrompt = async () => {
    await navigator.clipboard.writeText(prompt);
    toastManager.add({
      type: "success",
      title: "Workflow prompt copied",
      description: "Paste it into any thread to exercise the current Meld workflow contract.",
    });
  };

  return (
    <section className="grid w-full max-w-6xl gap-4 px-5 py-8 lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.15fr)]">
      <div className="min-w-0 rounded-md border border-border/70 bg-background p-4 shadow-sm/5">
        <div className="flex items-center gap-2">
          <div className="grid size-8 place-items-center rounded-md border border-border/70 bg-muted/30">
            <BotIcon className="size-4 text-foreground/75" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground">Start with Meld</h1>
            <p className="truncate text-xs text-muted-foreground">
              Planner, worker pool, verifier, and final reviewer.
            </p>
          </div>
        </div>

        <label className="mt-4 grid gap-2">
          <span className="text-xs font-medium text-muted-foreground">Project goal</span>
          <Textarea
            value={goal}
            onChange={(event) => setGoal(event.currentTarget.value)}
            className="bg-background"
            rows={7}
          />
        </label>

        <div className="mt-4 grid gap-2 text-xs text-muted-foreground">
          <div className="flex items-center justify-between gap-2">
            <span>Mode</span>
            <span className="font-mono text-foreground">{settings.meld.workflow.mode}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Workers</span>
            <span className="font-mono text-foreground">
              {settings.meld.workflow.maxParallelWorkers}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Quota handoff</span>
            <span className="font-mono text-foreground">
              {Math.round(settings.meld.workflow.quotaWarnRemainingFraction * 100)}% /{" "}
              {Math.round(settings.meld.workflow.quotaHardRouteRemainingFraction * 100)}%
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void prepareDraft()}>
            <ArrowRightIcon className="size-4" />
            Prepare draft
          </Button>
          <Button size="sm" variant="outline" onClick={() => void copyPrompt()}>
            <ClipboardIcon className="size-4" />
            Copy prompt
          </Button>
          <Button size="sm" variant="ghost" render={<Link to="/settings/meld" />}>
            <Settings2Icon className="size-4" />
            Configure
          </Button>
        </div>
      </div>

      <div className="min-w-0 rounded-md border border-border/70 bg-muted/15 p-4">
        <MeldWorkflowBoard snapshot={snapshot} />
      </div>
    </section>
  );
}

function selectPreparedDraftKey(
  projectRef: ScopedProjectRef,
  previousKeys: ReadonlySet<string>,
): string | null {
  const store = useComposerDraftStore.getState();
  const keys = store.listDraftThreadKeys();
  const newKey = keys.find((key) => !previousKeys.has(key));
  if (newKey) return newKey;

  const matching = keys
    .map((key) => ({ key, draft: store.getDraftThread(key as DraftId) }))
    .filter(
      (entry) =>
        entry.draft?.environmentId === projectRef.environmentId &&
        entry.draft.projectId === projectRef.projectId,
    )
    .sort((left, right) =>
      (right.draft?.createdAt ?? "").localeCompare(left.draft?.createdAt ?? ""),
    );
  return matching[0]?.key ?? null;
}
