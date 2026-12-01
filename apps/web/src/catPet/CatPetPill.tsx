import type { CatPetSnapshot, CatPetThread } from "@t3tools/contracts";
import {
  CAT_PET_ICONS,
  CAT_PET_LIST_MAX,
  CAT_PET_LOOK_ICONS,
  catPetDotColors,
  catPetStatusLine,
  catPetTaskCounts,
  catPetTaskLook,
  type CatPetDotTheme,
  type CatPetIconName,
  type CatPetTaskCounts,
} from "@t3tools/shared/catPetSprite";
import { useGT } from "gt-react";

import { useTheme } from "../hooks/useTheme";
import { cn } from "../lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";

// The in-app pet's pill, drawn like the desktop pet's (see apps/desktop/src/catPet/catPetPage.ts)
// in the app's own colours: a tiny bar under her with status dots that opens into icon buttons,
// and a task list that opens under it or beside her. Nothing is drawn over her.

/** Her own colour (catPetDotColors) as an inline fill; none keeps the theme's class colour. */
const fill = (color: string | null | undefined) =>
  color == null ? undefined : { backgroundColor: color };

const LOOK_COLORS = {
  "needs-you": "bg-warning",
  limited: "bg-warning",
  failed: "bg-destructive",
  done: "bg-success",
} as const;

function Icon(props: {
  readonly name: CatPetIconName;
  readonly className?: string;
  readonly strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={props.className}
      fill="none"
      stroke="currentColor"
      strokeWidth={props.strokeWidth ?? 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {CAT_PET_ICONS[props.name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** A count beside a dot, smaller than any text style: it has to fit in a 12 px pill. */
const COUNT_STYLE = { fontSize: 9, lineHeight: 1 } as const;

function Dots(props: {
  readonly counts: CatPetTaskCounts;
  readonly reduced: boolean;
  readonly colors: CatPetDotTheme | null;
}) {
  const { counts } = props;
  const working = counts.working > 3 ? 1 : counts.working;
  return (
    <span className="flex items-center gap-0.75">
      {Array.from({ length: working }, (_, index) => (
        <span
          key={index}
          className={cn("size-1.5 rounded-full bg-primary", props.reduced ? null : "animate-pulse")}
          style={{ animationDelay: `${index * 300}ms`, ...fill(props.colors?.work) }}
        />
      ))}
      {counts.working > 3 ? (
        <span className="font-bold opacity-60" style={COUNT_STYLE}>
          {counts.working}
        </span>
      ) : null}
      {counts.attention > 0 ? (
        <span className="size-1.5 rounded-full bg-warning" style={fill(props.colors?.ask)} />
      ) : null}
      {counts.attention > 1 ? (
        <span className="font-bold opacity-60" style={COUNT_STYLE}>
          {counts.attention}
        </span>
      ) : null}
      {counts.done > 0 ? (
        <span
          className="flex size-2 items-center justify-center rounded-full bg-success text-white"
          style={fill(props.colors?.ok)}
        >
          <Icon name="check" className="size-1.5" strokeWidth={4.5} />
        </span>
      ) : null}
    </span>
  );
}

function Badge(props: {
  readonly thread: CatPetThread;
  readonly reduced: boolean;
  readonly colors: CatPetDotTheme | null;
}) {
  const look = catPetTaskLook(props.thread.kind);
  if (look === "working") {
    return (
      <span
        className={cn(
          "m-px size-3.5 shrink-0 rounded-full border-2 border-primary border-t-transparent",
          props.reduced ? null : "animate-spin",
        )}
        style={
          props.colors === null
            ? undefined
            : { borderColor: props.colors.work, borderTopColor: "transparent" }
        }
      />
    );
  }
  return (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full text-white",
        LOOK_COLORS[look],
      )}
      style={fill(
        look === "needs-you" ? props.colors?.ask : look === "done" ? props.colors?.ok : null,
      )}
    >
      <Icon name={CAT_PET_LOOK_ICONS[look]} className="size-2.5" strokeWidth={2.6} />
    </span>
  );
}

const GLASS =
  "border border-border/70 bg-popover/90 text-popover-foreground shadow-md backdrop-blur-md";
const PRESS = "hover:bg-accent";

export function CatPetPill(props: {
  readonly snapshot: CatPetSnapshot | null;
  /** Her own colour, from her pet.json, for the running dots. */
  readonly accent: string | null;
  readonly open: boolean;
  readonly listOpen: boolean;
  /** Where the list goes: under the pill when there is room, else beside her. */
  readonly listPlacement: "below" | "left" | "right";
  /** How far from the pill's centre a list beside her starts, to clear her and the open pill. */
  readonly clearance: number;
  readonly reduced: boolean;
  readonly now: Date;
  readonly onNewChat: () => void;
  readonly onToggleList: () => void;
  readonly onOpenThread: (thread: CatPetThread) => void;
}) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const colors = catPetDotColors(props.accent)?.[resolvedTheme] ?? null;
  const counts = catPetTaskCounts(props.snapshot);
  const any = counts.working + counts.attention + counts.done > 0;
  const line = catPetStatusLine(props.snapshot, { now: props.now });
  const threads = (props.snapshot?.threads ?? []).slice(0, CAT_PET_LIST_MAX);
  const words = {
    "needs-you": gt("Needs you"),
    limited: gt("Usage limit"),
    failed: gt("Failed"),
    working: gt("Working"),
    done: gt("Done"),
  } as const;
  const motion = props.reduced ? null : "transition-all duration-200 ease-out";
  return (
    <div className="pointer-events-auto relative mt-1 flex h-10 w-full justify-center">
      {/* The closed pill, with its dots. */}
      <div
        className={cn(
          "absolute top-0 flex items-center justify-center rounded-full bg-muted-foreground/45 px-1.75 shadow-xs",
          any ? "h-3 min-w-11" : "h-2 w-11",
          props.open ? "opacity-0" : "opacity-100",
          motion,
        )}
      >
        {any ? <Dots counts={counts} reduced={props.reduced} colors={colors} /> : null}
      </div>
      {/* The open pill: icon buttons with thin dividers. */}
      <div
        className={cn(
          "absolute top-0 flex h-10 origin-top items-center rounded-full px-1",
          GLASS,
          props.open
            ? "scale-100 opacity-100"
            : "pointer-events-none scale-x-40 scale-y-20 opacity-0",
          motion,
        )}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                tabIndex={-1}
                aria-label={gt("New chat")}
                onClick={props.onNewChat}
                className={cn(
                  "flex h-8 min-w-9.5 items-center justify-center rounded-full px-2",
                  PRESS,
                )}
              />
            }
          >
            <Icon name="pencil" className="size-4.5" />
          </TooltipTrigger>
          <TooltipPopup side="bottom">{gt("New chat")}</TooltipPopup>
        </Tooltip>
        {any ? (
          <>
            <span className="mx-0.5 h-4.5 w-px bg-current opacity-15" />
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={gt("Tasks")}
                    onClick={props.onToggleList}
                    className={cn("flex h-8 items-center gap-1.5 rounded-full px-2", PRESS)}
                  />
                }
              >
                <Dots counts={counts} reduced={props.reduced} colors={colors} />
                <Icon
                  name="chevron"
                  className={cn("size-3.5", motion, props.listOpen ? "rotate-180" : null)}
                />
              </TooltipTrigger>
              <TooltipPopup side="bottom">{line}</TooltipPopup>
            </Tooltip>
          </>
        ) : null}
      </div>
      {props.listOpen && threads.length > 0 ? (
        <div
          className={cn(
            "absolute w-60 rounded-2xl p-1",
            GLASS,
            props.listPlacement === "below" ? "top-12" : "bottom-0",
          )}
          style={
            props.listPlacement === "left"
              ? { right: `calc(50% + ${props.clearance}px)` }
              : props.listPlacement === "right"
                ? { left: `calc(50% + ${props.clearance}px)` }
                : undefined
          }
        >
          {threads.map((thread) => (
            <button
              key={`${thread.environmentId}:${thread.threadId}`}
              type="button"
              tabIndex={-1}
              onClick={() => props.onOpenThread(thread)}
              className={cn(
                "flex h-7.5 w-full items-center gap-2 rounded-lg px-2 text-left",
                PRESS,
              )}
            >
              <Badge thread={thread} reduced={props.reduced} colors={colors} />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-xs",
                  thread.title === "" ? "text-muted-foreground" : null,
                )}
              >
                {thread.title === "" ? words[catPetTaskLook(thread.kind)] : thread.title}
              </span>
              <span className="max-w-19 shrink-0 truncate text-2xs text-muted-foreground">
                {thread.machine}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
