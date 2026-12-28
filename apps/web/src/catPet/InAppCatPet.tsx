import type { CatPetStatus, CatPetThread } from "@t3tools/contracts/catPet";
import {
  CAT_PET_DONE_LOOPS,
  CAT_PET_LIST_MAX,
  CAT_PET_SLEEP_AFTER_MS,
  catPetDisplayWidth,
  catPetLoopDuration,
  isCatPetBusy,
  resolveCatPetState,
} from "@t3tools/shared/catPetSprite";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { openCommandPalette } from "../commandPaletteBus";
import { isElectron } from "../env";
import { useClientSettings } from "../hooks/useSettings";
import { CatPetPill } from "./CatPetPill";
import { CatPetSprite } from "./CatPetSprite";
import { getCatPetSnapshot, subscribeCatPetSnapshot } from "./catPetStore";
import { openNextWaitingThread } from "./startCatPet";
import { useCatPetChoices } from "./useCatPets";

const POSITION_KEY = "catgirl:in-app-pet-position";
/** The gap between her, the pill and the list is crossed without closing the pill. */
const CLOSE_MS = 320;
const PILL_ZONE = 44;
const LIST_ROW = 30;

function readPosition(): { right: number; bottom: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null") as unknown;
    if (typeof raw === "object" && raw !== null && "right" in raw && "bottom" in raw) {
      const { right, bottom } = raw as { right: unknown; bottom: unknown };
      if (typeof right === "number" && typeof bottom === "number") return { right, bottom };
    }
  } catch {}
  return { right: 24, bottom: 24 + PILL_ZONE };
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
}

/**
 * The pet inside the app window, where a floating one can't work: the browser build, Wayland,
 * or when she picks it. Same art, moods and pill as on the desktop; drag it within the window.
 * She is already in the app, so a click opens the next thread waiting on her, or else her task list.
 */
export function InAppCatPet() {
  const settings = useClientSettings((s) => s.catPet);
  const snapshot = useSyncExternalStore(subscribeCatPetSnapshot, getCatPetSnapshot);
  const systemReduced = useReducedMotion();
  const navigate = useNavigate();
  const router = useRouter();
  const [status, setStatus] = useState<CatPetStatus | null>(null);
  const [hover, setHover] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const [held, setHeld] = useState(false);
  const [position, setPosition] = useState(readPosition);
  const [celebrating, setCelebrating] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const drag = useRef<{
    x: number;
    y: number;
    right: number;
    bottom: number;
    moved: boolean;
  } | null>(null);
  const lastSeq = useRef<number | null>(null);
  const pets = useCatPetChoices(isElectron && settings.customPets);
  const pet = pets?.find((choice) => choice.id === settings.petId) ?? pets?.[0] ?? null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Asks the desktop app whether the floating pet works here (not on Wayland).
  useEffect(() => {
    const bridge = window.catgirlPet;
    if (bridge === undefined || !settings.enabled) return;
    let cancelled = false;
    void bridge
      .getStatus()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [settings]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A finished run plays done a few times; the timer that ends it is an outside clock.
  useEffect(() => {
    const seq = snapshot?.celebrateSeq ?? null;
    if (seq === null) return;
    const previous = lastSeq.current;
    lastSeq.current = seq;
    if (previous === null || seq <= previous || pet === null) return;
    const ms = catPetLoopDuration(pet.spec.animations.done) * CAT_PET_DONE_LOOPS;
    setCelebrating(true);
    const timer = window.setTimeout(() => setCelebrating(false), ms);
    return () => window.clearTimeout(timer);
  }, [snapshot?.celebrateSeq, pet]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Wakes once when ten idle minutes are up, to show her asleep.
  useEffect(() => {
    const idleSince = snapshot?.mood === "idle" ? snapshot.idleSince : null;
    if (idleSince === null) return;
    const wait = idleSince + CAT_PET_SLEEP_AFTER_MS - Date.now();
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), wait + 50);
    return () => window.clearTimeout(timer);
  }, [snapshot?.mood, snapshot?.idleSince]);

  const inApp =
    settings.enabled &&
    (!isElectron || settings.placement === "in-app" || status?.placement === "in-app");
  if (!inApp || pet === null) return null;

  const state = resolveCatPetState({
    mood: snapshot?.mood ?? "idle",
    held,
    celebrating,
    appClosed: false,
    idleSince: snapshot?.idleSince ?? null,
    now,
  });
  if (settings.showWhen === "busy" && !isCatPetBusy(state)) return null;
  const reduced = settings.motion === "reduced" || (settings.motion === "system" && systemReduced);
  const width = catPetDisplayWidth(settings.size, pet.spec.imageRendering);
  const threads = snapshot?.threads ?? [];
  const height = Math.round((width * pet.spec.cell.height) / pet.spec.cell.width);
  const open = (thread: CatPetThread) => {
    setListOpen(false);
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: thread.environmentId, threadId: thread.threadId },
    });
  };
  const enter = () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    setHover(true);
  };
  const leave = () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setHover(false);
      setListOpen(false);
    }, CLOSE_MS);
  };
  const listShown = listOpen && threads.length > 0;
  const listHeight = Math.min(threads.length, CAT_PET_LIST_MAX) * LIST_ROW + 18;
  // Under the pill when the window has room, else beside her on the roomier side.
  const listPlacement =
    position.bottom >= listHeight + 8
      ? "below"
      : position.right > window.innerWidth - position.right - width
        ? "right"
        : "left";

  return (
    <div
      className="pointer-events-none fixed z-40 flex flex-col items-center"
      style={{
        right: position.right,
        bottom: Math.max(0, position.bottom - PILL_ZONE),
        width: Math.max(width, 120),
      }}
      aria-hidden
      onPointerEnter={enter}
      onPointerLeave={leave}
    >
      <div
        className="pointer-events-auto relative cursor-pointer touch-none transition-opacity duration-200"
        // Faded while nothing draws her attention; full when hovered, held or asking for you.
        style={
          hover || held || snapshot?.mood === "needs-you"
            ? { width, height }
            : { width, height, opacity: settings.opacity / 100 }
        }
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, ...position, moved: false };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (start === null) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (!start.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
          start.moved = true;
          setHeld(true);
          setListOpen(false);
          setPosition({
            right: Math.max(0, Math.min(window.innerWidth - width, start.right - dx)),
            bottom: Math.max(PILL_ZONE, Math.min(window.innerHeight - height, start.bottom - dy)),
          });
        }}
        onPointerUp={() => {
          const start = drag.current;
          drag.current = null;
          setHeld(false);
          if (start?.moved === true) {
            try {
              localStorage.setItem(POSITION_KEY, JSON.stringify(position));
            } catch {}
            return;
          }
          if (settings.clickAction !== "tasks" && openNextWaitingThread(router)) {
            setListOpen(false);
            return;
          }
          if (threads.length > 0) setListOpen((value) => !value);
        }}
      >
        <CatPetSprite
          spec={pet.spec}
          sheetUrl={pet.sheetUrl}
          state={state}
          width={width}
          reduced={reduced}
        />
      </div>
      <div
        className="w-full transition-opacity duration-200"
        style={
          hover || held || listShown || snapshot?.mood === "needs-you"
            ? undefined
            : { opacity: settings.opacity / 100 }
        }
      >
        <CatPetPill
          snapshot={snapshot}
          accent={pet.spec.accent}
          open={(hover && !held) || listShown}
          listOpen={listShown}
          listPlacement={listPlacement}
          clearance={Math.max(width, 120) / 2 + 4}
          reduced={reduced}
          now={new Date(now)}
          onNewChat={() => openCommandPalette({ open: "new-thread-in" })}
          onToggleList={() => setListOpen((value) => !value)}
          onOpenThread={open}
        />
      </div>
    </div>
  );
}
