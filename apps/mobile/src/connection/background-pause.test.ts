import { describe, expect, it } from "@effect/vitest";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import { vi } from "vite-plus/test";

const appState = vi.hoisted(() => ({
  listeners: new Set<(state: string) => void>(),
  emit(state: string) {
    for (const listener of appState.listeners) listener(state);
  },
}));

vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, listener: (state: string) => void) => {
      appState.listeners.add(listener);
      return { remove: () => appState.listeners.delete(listener) };
    },
  },
}));

const stay = vi.hoisted(() => ({
  holding: false,
  released: 0,
  listeners: new Set<(reason: string) => void>(),
  end(reason: string) {
    for (const listener of stay.listeners) listener(reason);
  },
}));

vi.mock("./stay-connected-native", () => ({
  stayConnectedHolding: () => stay.holding,
  releaseStayConnected: () => {
    stay.released += 1;
    stay.holding = false;
  },
  onStayConnectedEnd: (listener: (reason: string) => void) => {
    stay.listeners.add(listener);
    return () => stay.listeners.delete(listener);
  },
}));

import { BACKGROUND_GRACE_MS, connectionsSuspended, layer } from "./background-pause";

function harness() {
  const calls: boolean[] = [];
  const registry = EnvironmentRegistry.EnvironmentRegistry.of({
    setSuspended: (suspended: boolean) => Effect.sync(() => calls.push(suspended)),
  } as unknown as EnvironmentRegistry.EnvironmentRegistry["Service"]);
  return {
    calls,
    build: Layer.build(
      layer.pipe(Layer.provide(Layer.succeed(EnvironmentRegistry.EnvironmentRegistry, registry))),
    ),
  };
}

const settle = Effect.gen(function* () {
  for (let i = 0; i < 5; i++) yield* Effect.yieldNow;
});

describe("background pause", () => {
  it.effect("pauses connections after the grace period and resumes them on return", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { calls, build } = harness();
        yield* build;

        appState.emit("background");
        yield* settle;
        yield* TestClock.adjust(`${BACKGROUND_GRACE_MS - 1_000} millis`);
        expect(calls).toEqual([]);
        expect(connectionsSuspended()).toBe(false);

        yield* TestClock.adjust("1 second");
        yield* settle;
        expect(calls).toEqual([true]);
        expect(connectionsSuspended()).toBe(true);

        appState.emit("active");
        expect(connectionsSuspended()).toBe(false);
        yield* settle;
        expect(calls).toEqual([true, false]);
      }),
    ),
  );

  it.effect("keeps connections through a quick app switch", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { calls, build } = harness();
        yield* build;

        appState.emit("background");
        yield* settle;
        yield* TestClock.adjust("20 seconds");
        appState.emit("inactive");
        appState.emit("active");
        yield* settle;
        yield* TestClock.adjust(`${BACKGROUND_GRACE_MS * 2} millis`);
        yield* settle;

        expect(calls).not.toContain(true);
      }),
    ),
  );

  it.effect("leaves the connections to a stay-connected window, which ends them", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { calls, build } = harness();
        yield* build;
        stay.holding = true;
        stay.released = 0;

        appState.emit("background");
        yield* settle;
        yield* TestClock.adjust(`${BACKGROUND_GRACE_MS * 3} millis`);
        yield* settle;
        expect(calls).toEqual([]);

        stay.end("time");
        yield* settle;
        expect(calls).toEqual([true]);
        expect(connectionsSuspended()).toBe(true);
        expect(stay.released).toBe(1);

        appState.emit("active");
        yield* settle;
        expect(calls).toEqual([true, false]);
      }),
    ),
  );

  it.effect("falls back to the grace when the service could not start", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { calls, build } = harness();
        yield* build;
        stay.holding = false;

        appState.emit("background");
        yield* settle;
        stay.end("failed");
        yield* settle;
        expect(calls).toEqual([]);
        yield* TestClock.adjust(`${BACKGROUND_GRACE_MS} millis`);
        yield* settle;
        expect(calls).toEqual([true]);
      }),
    ),
  );
});
