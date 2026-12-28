import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  type ConnectQueue,
  type ConnectRank,
  type ConnectOrderingShape,
  makeConnectQueue,
  pickConnectAdmissions,
} from "./connectQueue.ts";

const id = (name: string) => EnvironmentId.make(name);

describe("pickConnectAdmissions", () => {
  it("starts the screen's and the busy environments at once, then the rest by recency", () => {
    const waiting = [
      { environmentId: id("old"), rank: { tier: 2, recency: 10 }, arrival: 0 },
      { environmentId: id("busy"), rank: { tier: 1, recency: 5 }, arrival: 1 },
      { environmentId: id("newer"), rank: { tier: 2, recency: 30 }, arrival: 2 },
      { environmentId: id("screen"), rank: { tier: 0, recency: 0 }, arrival: 3 },
      { environmentId: id("newest"), rank: { tier: 2, recency: 40 }, arrival: 4 },
    ] as const;

    expect(pickConnectAdmissions(waiting, 0, 2)).toEqual([id("screen"), id("busy")]);
    expect(pickConnectAdmissions(waiting, 0, 4)).toEqual([
      id("screen"),
      id("busy"),
      id("newest"),
      id("newer"),
    ]);
    expect(pickConnectAdmissions(waiting.slice(0, 1).concat(waiting.slice(2, 3)), 1, 2)).toEqual([
      id("newer"),
    ]);
  });

  it("keeps arrival order between equal ranks", () => {
    const rank = { tier: 2, recency: 0 } as const;
    expect(
      pickConnectAdmissions(
        [
          { environmentId: id("b"), rank, arrival: 1 },
          { environmentId: id("a"), rank, arrival: 0 },
          { environmentId: id("c"), rank, arrival: 2 },
        ],
        0,
        2,
      ),
    ).toEqual([id("a"), id("b")]);
  });
});

const makeOrdering = Effect.fnUntraced(function* (ranks: Map<EnvironmentId, ConnectRank>) {
  const ready = yield* Deferred.make<void>();
  const changes = yield* PubSub.unbounded<void>();
  const returnListeners = new Set<() => void>();
  const ordering: ConnectOrderingShape = {
    rank: (environmentId) => ranks.get(environmentId) ?? { tier: 2, recency: 0 },
    ready: Deferred.await(ready),
    changes: Stream.fromPubSub(changes),
    onReturn: (listener) => {
      returnListeners.add(listener);
      return () => returnListeners.delete(listener);
    },
  };
  return {
    ordering,
    markReady: Deferred.succeed(ready, undefined),
    changed: PubSub.publish(changes, undefined),
    appReturned: () => {
      for (const listener of returnListeners) listener();
    },
  };
});

/** Starts `admit` for each environment and reports which ones have their turn. */
const startAll = Effect.fnUntraced(function* (
  queue: ConnectQueue,
  environmentIds: ReadonlyArray<EnvironmentId>,
) {
  const fibers = new Map<EnvironmentId, Fiber.Fiber<Effect.Effect<void>>>();
  for (const environmentId of environmentIds) {
    fibers.set(environmentId, yield* Effect.forkChild(queue.admit(environmentId)));
  }
  yield* Effect.yieldNow;
  const admitted = () =>
    [...fibers]
      .filter(([, fiber]) => {
        const exit = fiber.pollUnsafe();
        return exit !== undefined && Exit.isSuccess(exit);
      })
      .map(([key]) => key);
  const release = (environmentId: EnvironmentId) =>
    Fiber.join(fibers.get(environmentId)!).pipe(Effect.flatten, Effect.andThen(Effect.yieldNow));
  return { fibers, admitted, release };
});

describe("makeConnectQueue", () => {
  it.effect("connects in order of importance, at most two of the rest at a time", () =>
    Effect.gen(function* () {
      const ranks = new Map<EnvironmentId, ConnectRank>([
        [id("screen"), { tier: 0, recency: 0 }],
        [id("busy"), { tier: 1, recency: 50 }],
        [id("a"), { tier: 2, recency: 30 }],
        [id("b"), { tier: 2, recency: 20 }],
        [id("c"), { tier: 2, recency: 10 }],
      ]);
      const { ordering, markReady } = yield* makeOrdering(ranks);
      const queue = yield* makeConnectQueue(ordering);
      const all = [id("c"), id("b"), id("a"), id("busy"), id("screen")];
      yield* queue.beginWave(all);
      yield* markReady;
      const run = yield* startAll(queue, all);

      // Both important ones start at once; the rest wait while two connects are in flight.
      expect(run.admitted()).toEqual([id("busy"), id("screen")]);
      yield* run.release(id("screen"));
      expect(run.admitted()).toEqual([id("a"), id("busy"), id("screen")]);
      yield* run.release(id("busy"));
      expect(run.admitted()).toEqual([id("b"), id("a"), id("busy"), id("screen")]);
      yield* run.release(id("b"));
      expect(run.admitted()).toEqual([id("c"), id("b"), id("a"), id("busy"), id("screen")]);
    }),
  );

  it.effect("lets retries and environments outside the wave pass straight through", () =>
    Effect.gen(function* () {
      const { ordering, markReady } = yield* makeOrdering(new Map());
      const queue = yield* makeConnectQueue(ordering);
      yield* queue.beginWave([id("a"), id("b"), id("c")]);
      yield* markReady;
      const run = yield* startAll(queue, [id("a"), id("b"), id("c"), id("new")]);
      expect(run.admitted()).toEqual([id("a"), id("b"), id("new")]);

      // a failed: its retry keeps its backoff instead of queueing behind c.
      yield* run.release(id("a"));
      const retry = yield* Effect.forkChild(queue.admit(id("a")));
      yield* Effect.yieldNow;
      expect(retry.pollUnsafe()).toBeDefined();
      expect(run.admitted()).toEqual([id("a"), id("b"), id("c"), id("new")]);
    }),
  );

  it.effect("frees the place of a connect that is stuck", () =>
    Effect.gen(function* () {
      const { ordering, markReady } = yield* makeOrdering(new Map());
      const queue = yield* makeConnectQueue(ordering);
      const all = [id("a"), id("b"), id("c")];
      yield* queue.beginWave(all);
      yield* markReady;
      const run = yield* startAll(queue, all);
      expect(run.admitted()).toEqual([id("a"), id("b")]);

      yield* TestClock.adjust("14 seconds");
      expect(run.admitted()).toEqual([id("a"), id("b")]);
      yield* TestClock.adjust("1 second");
      yield* Effect.yieldNow;
      expect(run.admitted()).toEqual([id("a"), id("b"), id("c")]);
    }),
  );

  it.effect("waits briefly for the ranks, except for the environment on screen", () =>
    Effect.gen(function* () {
      const ranks = new Map<EnvironmentId, ConnectRank>([[id("screen"), { tier: 0, recency: 0 }]]);
      const { ordering } = yield* makeOrdering(ranks);
      const queue = yield* makeConnectQueue(ordering);
      const all = [id("a"), id("screen"), id("b")];
      yield* queue.beginWave(all);
      const run = yield* startAll(queue, all);
      expect(run.admitted()).toEqual([id("screen")]);
      yield* TestClock.adjust("1999 millis");
      expect(run.admitted()).toEqual([id("screen")]);

      yield* TestClock.adjust("1 millis");
      yield* Effect.yieldNow;
      expect(run.admitted()).toEqual([id("a"), id("screen")]);
    }),
  );

  it.effect("moves a waiting environment to the front when its screen opens", () =>
    Effect.gen(function* () {
      const ranks = new Map<EnvironmentId, ConnectRank>();
      const { ordering, markReady, changed } = yield* makeOrdering(ranks);
      const queue = yield* makeConnectQueue(ordering);
      const all = [id("a"), id("b"), id("c"), id("d")];
      yield* queue.beginWave(all);
      yield* markReady;
      const run = yield* startAll(queue, all);
      expect(run.admitted()).toEqual([id("a"), id("b")]);

      ranks.set(id("d"), { tier: 0, recency: 0 });
      yield* changed;
      yield* Effect.yieldNow;
      expect(run.admitted()).toEqual([id("a"), id("b"), id("d")]);
    }),
  );

  it.effect("drops a waiter whose attempt is cancelled", () =>
    Effect.gen(function* () {
      const { ordering, markReady } = yield* makeOrdering(new Map());
      const queue = yield* makeConnectQueue(ordering);
      const all = [id("a"), id("b"), id("c"), id("d")];
      yield* queue.beginWave(all);
      yield* markReady;
      const run = yield* startAll(queue, all);
      yield* Fiber.interrupt(run.fibers.get(id("c"))!);
      // c stays in its wave (a wakeup may retry it at once), so d waits out the gathering.
      yield* run.release(id("b"));
      expect(run.admitted()).toEqual([id("a"), id("b")]);
      yield* TestClock.adjust("1500 millis");
      expect(run.admitted()).toEqual([id("a"), id("b"), id("d")]);
    }),
  );

  it.effect("ends a wave after its window, so later attempts do not wait", () =>
    Effect.gen(function* () {
      const { ordering, markReady } = yield* makeOrdering(new Map());
      const queue = yield* makeConnectQueue(ordering);
      yield* queue.beginWave([id("a"), id("b"), id("c")]);
      yield* markReady;
      yield* TestClock.adjust("30 seconds");
      const run = yield* startAll(queue, [id("a"), id("b"), id("c")]);
      expect(run.admitted()).toEqual([id("a"), id("b"), id("c")]);
    }),
  );

  it.effect("queues every reconnect after the app returns, however late each one arrives", () =>
    Effect.gen(function* () {
      const ranks = new Map<EnvironmentId, ConnectRank>([
        [id("newest"), { tier: 2, recency: 30 }],
        [id("newer"), { tier: 2, recency: 20 }],
      ]);
      const { ordering, markReady, appReturned } = yield* makeOrdering(ranks);
      const queue = yield* makeConnectQueue(ordering);
      yield* markReady;
      const all = [id("old"), id("older"), id("newer"), id("newest")];
      // The cold start: every environment connects once, so the queue knows them.
      for (const environmentId of all) yield* Effect.flatten(queue.admit(environmentId));

      yield* TestClock.adjust("1 minute");
      appReturned();
      // The least important arrive first, as frozen backoff timers or dead sockets would.
      const early = yield* startAll(queue, [id("old"), id("older")]);
      yield* TestClock.adjust("700 millis");
      expect(early.admitted()).toEqual([]);
      const late = yield* startAll(queue, [id("newer"), id("newest")]);
      expect(late.admitted()).toEqual([id("newer"), id("newest")]);
      expect(early.admitted()).toEqual([]);
      yield* late.release(id("newest"));
      expect(early.admitted()).toEqual([id("old")]);
    }),
  );

  it.effect("stops waiting for a member that never comes once the gathering ends", () =>
    Effect.gen(function* () {
      const ranks = new Map<EnvironmentId, ConnectRank>([[id("live"), { tier: 2, recency: 50 }]]);
      const { ordering, markReady, appReturned } = yield* makeOrdering(ranks);
      const queue = yield* makeConnectQueue(ordering);
      yield* markReady;
      for (const environmentId of [id("live"), id("dropped")]) {
        yield* Effect.flatten(queue.admit(environmentId));
      }
      yield* TestClock.adjust("1 minute");
      appReturned();
      // "live" kept its connection and never asks; "dropped" waits for it only briefly.
      const run = yield* startAll(queue, [id("dropped")]);
      expect(run.admitted()).toEqual([]);
      yield* TestClock.adjust("1500 millis");
      expect(run.admitted()).toEqual([id("dropped")]);
    }),
  );
});
