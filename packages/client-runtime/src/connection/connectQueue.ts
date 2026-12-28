import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

/**
 * Catgirl Code: an environment's place when a client connects many at once. Tier 0: on screen.
 * Tier 1: an agent works there, or it had the latest activity. Tier 2: the rest, newest first.
 */
export interface ConnectRank {
  readonly tier: 0 | 1 | 2;
  /** Epoch millis of the environment's latest activity, 0 when unknown. */
  readonly recency: number;
}

export interface ConnectOrderingShape {
  /** Read each time the queue decides, so it should be cheap and synchronous. */
  readonly rank: (environmentId: EnvironmentId) => ConnectRank;
  /** Completes once `rank` reflects the cached data. The queue waits for it only briefly. */
  readonly ready: Effect.Effect<void>;
  /** Emits when ranks change, for example when a waiting environment's thread opens. */
  readonly changes: Stream.Stream<void>;
  /**
   * Calls `listener` the moment the app returns to the foreground, before any timer that was
   * frozen in the background fires, so the reconnects that follow all join one wave.
   */
  readonly onReturn?: (listener: () => void) => () => void;
}

/**
 * Turns the connect queue on. A client that provides no ordering (the default, used by the
 * web and desktop apps) connects every environment at once, as upstream does.
 */
export class ConnectOrdering extends Context.Reference<ConnectOrderingShape | undefined>(
  "@t3tools/client-runtime/connection/connectQueue/ConnectOrdering",
  { defaultValue: () => undefined },
) {}

/** Connects of one wave in flight at once before the rest wait their turn. */
const CONNECT_QUEUE_LIMIT = 2;

export interface ConnectQueueOptions {
  readonly limit?: number;
  /**
   * How long one admitted connect holds its place. A connect stuck past it keeps running,
   * but no longer holds up the queue.
   */
  readonly slotTimeout?: Duration.Input;
  /** How long after a wave starts a first attempt still joins it. */
  readonly waveWindow?: Duration.Input;
  /** How long the first wave waits for `ordering.ready` before it orders with what it has. */
  readonly readyTimeout?: Duration.Input;
}

export interface WaitingConnect {
  readonly environmentId: EnvironmentId;
  readonly rank: ConnectRank;
  /** Arrival order; the tie-break. */
  readonly arrival: number;
}

/**
 * Which waiting environments start now. Tiers 0 and 1 always start; the rest start while
 * fewer than `limit` connects are in flight, best rank first.
 */
/** Whether `left` connects before `right`, arrival order aside. */
function outranks(left: ConnectRank, right: ConnectRank): boolean {
  return left.tier < right.tier || (left.tier === right.tier && left.recency > right.recency);
}

export function pickConnectAdmissions(
  waiting: ReadonlyArray<WaitingConnect>,
  inFlight: number,
  limit: number,
): ReadonlyArray<EnvironmentId> {
  const ordered = [...waiting].sort(
    (left, right) =>
      left.rank.tier - right.rank.tier ||
      right.rank.recency - left.rank.recency ||
      left.arrival - right.arrival,
  );
  const picked: EnvironmentId[] = [];
  for (const entry of ordered) {
    if (entry.rank.tier < 2 || inFlight + picked.length < limit) {
      picked.push(entry.environmentId);
    }
  }
  return picked;
}

interface Waiter {
  readonly environmentId: EnvironmentId;
  readonly arrival: number;
  readonly admitted: Deferred.Deferred<Slot>;
  /** Set when admitted, so an attempt cancelled in the same instant frees its place. */
  slot: Slot | undefined;
}

interface Slot {
  released: boolean;
}

const FALLBACK_RANK: ConnectRank = { tier: 2, recency: 0 };
// Environments reach the queue one by one (after a resume, as each finds its old socket dead). For
// this long a waiting one starts only if no expected one that has not arrived yet outranks it.
const GATHER_MS = 1_500;
// A resume reports itself twice (the app turning active, then the wakeup); one wave covers both.
const WAVE_MERGE_MS = 2_000;

export interface ConnectQueue {
  /** Starts a wave: the next attempt of each of these environments waits for its turn. */
  readonly beginWave: (environmentIds: Iterable<EnvironmentId>) => Effect.Effect<void>;
  /**
   * Waits for the environment's turn when its wave has not admitted it yet, and returns the
   * effect that frees its place. Later attempts of the same wave, such as retries after a
   * failure, pass straight through and keep their usual backoff.
   */
  readonly admit: (environmentId: EnvironmentId) => Effect.Effect<Effect.Effect<void>>;
}

export const makeConnectQueue = Effect.fn("ConnectQueue.make")(function* (
  ordering: ConnectOrderingShape,
  options?: ConnectQueueOptions,
): Effect.fn.Return<ConnectQueue, never, Scope.Scope> {
  const scope = yield* Scope.Scope;
  const clock = yield* Clock.Clock;
  const now = () => clock.currentTimeMillisUnsafe();
  const limit = options?.limit ?? CONNECT_QUEUE_LIMIT;
  const slotTimeout = Duration.fromInputUnsafe(options?.slotTimeout ?? "15 seconds");
  const waveWindowMs = Duration.toMillis(
    Duration.fromInputUnsafe(options?.waveWindow ?? "30 seconds"),
  );
  const readyTimeout = Duration.fromInputUnsafe(options?.readyTimeout ?? "2 seconds");

  let ready = false;
  let gatherUntil = 0;
  let waveStartedAt: number | null = null;
  // A wave from the platform's return covers every environment.
  let everyEnvironmentPending = false;
  let arrivals = 0;
  const pendingInWave = new Set<EnvironmentId>();
  const known = new Set<EnvironmentId>();
  const admittedInWave = new Set<EnvironmentId>();
  const waiting = new Map<EnvironmentId, Waiter>();
  const inFlight = new Set<Slot>();

  const rankOf = (environmentId: EnvironmentId): ConnectRank => {
    try {
      return ordering.rank(environmentId);
    } catch {
      return FALLBACK_RANK;
    }
  };

  const freeSlot = (slot: Slot) => {
    if (slot.released) return;
    slot.released = true;
    inFlight.delete(slot);
    schedule();
  };

  // Synchronous, so no other fiber sees the queue half-updated.
  function schedule(): void {
    if (waiting.size === 0) return;
    const candidates = [...waiting.values()].map((waiter) => ({
      environmentId: waiter.environmentId,
      rank: rankOf(waiter.environmentId),
      arrival: waiter.arrival,
    }));
    // Until the ranks are known only the screen's environment starts. While the wave gathers,
    // one that a member still on its way outranks waits for it.
    const expected = now() < gatherUntil ? unarrivedRanks() : [];
    const picks = pickConnectAdmissions(
      candidates.filter((candidate) =>
        ready
          ? candidate.rank.tier < 2 || expected.every((rank) => outranks(candidate.rank, rank))
          : candidate.rank.tier === 0,
      ),
      inFlight.size,
      limit,
    );
    for (const environmentId of picks) {
      const waiter = waiting.get(environmentId);
      if (waiter === undefined) continue;
      waiting.delete(environmentId);
      admittedInWave.add(environmentId);
      const slot: Slot = { released: false };
      inFlight.add(slot);
      waiter.slot = slot;
      Deferred.doneUnsafe(waiter.admitted, Effect.succeed(slot));
    }
  }

  yield* ordering.ready.pipe(
    Effect.timeoutOrElse({ duration: readyTimeout, orElse: () => Effect.void }),
    Effect.andThen(
      Effect.sync(() => {
        ready = true;
        schedule();
      }),
    ),
    Effect.forkIn(scope),
  );
  yield* ordering.changes.pipe(
    Stream.runForEach(() => Effect.sync(schedule)),
    Effect.ignoreCause,
    Effect.forkIn(scope),
  );

  // A wave from the app's return names no members: every environment seen before may come.
  function unarrivedRanks(): ConnectRank[] {
    const ranks: ConnectRank[] = [];
    for (const environmentId of everyEnvironmentPending ? known : pendingInWave) {
      if (!waiting.has(environmentId) && !admittedInWave.has(environmentId)) {
        ranks.push(rankOf(environmentId));
      }
    }
    return ranks;
  }

  const isPending = (environmentId: EnvironmentId) =>
    !admittedInWave.has(environmentId) &&
    (everyEnvironmentPending || pendingInWave.has(environmentId));

  function startWave(environmentIds: Iterable<EnvironmentId> | "all"): void {
    const at = now();
    if (waveStartedAt === null || at - waveStartedAt >= WAVE_MERGE_MS) {
      waveStartedAt = at;
      gatherUntil = at + GATHER_MS;
      everyEnvironmentPending = false;
      pendingInWave.clear();
      admittedInWave.clear();
    }
    if (environmentIds === "all") {
      everyEnvironmentPending = true;
      return;
    }
    for (const environmentId of environmentIds) {
      if (!admittedInWave.has(environmentId)) pendingInWave.add(environmentId);
    }
  }

  if (ordering.onReturn !== undefined) {
    const stop = ordering.onReturn(() => startWave("all"));
    yield* Scope.addFinalizer(scope, Effect.sync(stop));
  }

  const beginWave = (environmentIds: Iterable<EnvironmentId>) =>
    Effect.sync(() => startWave(environmentIds));

  const admit = Effect.fnUntraced(function* (environmentId: EnvironmentId) {
    known.add(environmentId);
    // An environment added after the wave began, or one whose wave is over, does not wait.
    if (
      waveStartedAt === null ||
      now() - waveStartedAt >= waveWindowMs ||
      !isPending(environmentId)
    ) {
      return Effect.void;
    }
    const admitted = yield* Deferred.make<Slot>();
    const waiter: Waiter = { environmentId, arrival: arrivals++, admitted, slot: undefined };
    // A supervisor runs one attempt at a time, so an environment waits at most once.
    waiting.set(environmentId, waiter);
    schedule();
    const gatherLeft = gatherUntil - now();
    if (waiting.has(environmentId) && gatherLeft > 0) {
      yield* Effect.sleep(gatherLeft).pipe(
        Effect.andThen(Effect.sync(schedule)),
        Effect.forkIn(scope),
      );
    }
    const slot = yield* Deferred.await(admitted).pipe(
      Effect.onInterrupt(() =>
        Effect.sync(() => {
          if (waiting.get(environmentId) === waiter) waiting.delete(environmentId);
          if (waiter.slot !== undefined) freeSlot(waiter.slot);
        }),
      ),
    );
    yield* Effect.sleep(slotTimeout).pipe(
      Effect.andThen(Effect.sync(() => freeSlot(slot))),
      Effect.forkIn(scope),
    );
    return Effect.sync(() => freeSlot(slot));
  });

  return { beginWave, admit } satisfies ConnectQueue;
});
