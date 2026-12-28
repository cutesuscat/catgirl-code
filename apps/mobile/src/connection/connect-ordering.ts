import { ConnectOrdering, type ConnectRank } from "@t3tools/client-runtime/connection";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Deferred from "effect/Deferred";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AppState } from "react-native";

/**
 * Catgirl Code: which machines connect first after a cold start or a resume. The machine on
 * screen comes first, then machines with an agent working or the latest activity in their
 * cached chats, then the rest, newest activity first.
 */
export interface ConnectActivity {
  readonly working: ReadonlySet<EnvironmentId>;
  readonly latest: ReadonlyMap<EnvironmentId, number>;
  readonly mostRecent: EnvironmentId | null;
}

interface ActivityThread {
  readonly environmentId: EnvironmentId;
  readonly updatedAt: string;
}

const NO_ACTIVITY: ConnectActivity = { working: new Set(), latest: new Map(), mostRecent: null };

export function summarizeConnectActivity<T extends ActivityThread>(
  threads: ReadonlyArray<T>,
  isWorking: (thread: T) => boolean,
): ConnectActivity {
  const working = new Set<EnvironmentId>();
  const latest = new Map<EnvironmentId, number>();
  let mostRecent: EnvironmentId | null = null;
  let mostRecentAt = 0;
  for (const thread of threads) {
    if (isWorking(thread)) working.add(thread.environmentId);
    const at = Date.parse(thread.updatedAt);
    if (!Number.isFinite(at)) continue;
    if (at > (latest.get(thread.environmentId) ?? 0)) latest.set(thread.environmentId, at);
    if (at > mostRecentAt) {
      mostRecentAt = at;
      mostRecent = thread.environmentId;
    }
  }
  return { working, latest, mostRecent };
}

export function connectRankOf(
  environmentId: EnvironmentId,
  screenEnvironmentId: EnvironmentId | null,
  activity: ConnectActivity,
): ConnectRank {
  const recency = activity.latest.get(environmentId) ?? 0;
  if (environmentId === screenEnvironmentId) return { tier: 0, recency };
  if (activity.working.has(environmentId) || environmentId === activity.mostRecent) {
    return { tier: 1, recency };
  }
  return { tier: 2, recency };
}

const SCREEN_ENVIRONMENT_PATH =
  /^\/(?:threads|pull-requests|issues|workflows|environments|settings\/environments)\/([^/?#]+)/;

/** The machine a workspace pathname shows, if it shows one. */
export function screenEnvironmentIdFromPathname(pathname: string): EnvironmentId | null {
  const match = SCREEN_ENVIRONMENT_PATH.exec(pathname);
  if (!match?.[1]) return null;
  try {
    return EnvironmentId.make(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

let screenEnvironmentId: EnvironmentId | null = null;
let activitySource: () => ConnectActivity = () => NO_ACTIVITY;
let ready = false;
const changeListeners = new Set<() => void>();
const readyListeners = new Set<() => void>();

/** Called with the workspace pathname on every navigation change. */
export function setConnectScreenPathname(pathname: string): void {
  const next = screenEnvironmentIdFromPathname(pathname);
  if (next === screenEnvironmentId) return;
  screenEnvironmentId = next;
  for (const listener of changeListeners) listener();
}

/**
 * The cached chats' activity. Set from outside the connection layer, which the thread atoms
 * themselves depend on.
 */
export function setConnectActivitySource(source: () => ConnectActivity): void {
  activitySource = source;
}

/** Every machine has read its cached chats, so the activity is known. */
export function markConnectOrderingReady(): void {
  if (ready) return;
  ready = true;
  for (const listener of readyListeners) listener();
}

/** The cached chats' activity, as the connect order last read it. */
export function currentConnectActivity(): ConnectActivity {
  try {
    return activitySource();
  } catch {
    return NO_ACTIVITY;
  }
}

export const layer = Layer.effect(
  ConnectOrdering,
  Effect.gen(function* () {
    const readyDeferred = yield* Deferred.make<void>();
    const onReady = () => Deferred.doneUnsafe(readyDeferred, Effect.void);
    if (ready) onReady();
    else readyListeners.add(onReady);
    yield* Effect.addFinalizer(() => Effect.sync(() => readyListeners.delete(onReady)));
    const changes = Stream.callback<void>(
      (queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            const listener = () => Queue.offerUnsafe(queue, undefined);
            changeListeners.add(listener);
            return listener;
          }),
          (listener) => Effect.sync(() => changeListeners.delete(listener)),
        ),
      { bufferSize: 1, strategy: "sliding" },
    );
    return {
      // Synchronously from the AppState event, before timers frozen in the background fire.
      onReturn: (listener: () => void) => {
        let wasBackground = AppState.currentState === "background";
        const subscription = AppState.addEventListener("change", (state) => {
          if (state === "background") wasBackground = true;
          else if (state === "active" && wasBackground) {
            wasBackground = false;
            listener();
          }
        });
        return () => subscription.remove();
      },
      rank: (environmentId: EnvironmentId) =>
        connectRankOf(environmentId, screenEnvironmentId, currentConnectActivity()),
      ready: Deferred.await(readyDeferred),
      changes,
    };
  }),
);
