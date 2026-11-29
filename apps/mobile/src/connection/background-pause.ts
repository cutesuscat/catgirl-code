import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AppState } from "react-native";

/**
 * Catgirl Code: how long connections stay up once the app is in the background, so a quick app
 * switch comes back live. After that every connection and SSH session closes until the app is
 * active again; notifications come through the relay, not these sockets.
 */
export const BACKGROUND_GRACE_MS = 60_000;

let suspended = false;

/** True while the app's connections are paused for the background. */
export function connectionsSuspended(): boolean {
  return suspended;
}

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
    const changes = yield* Queue.sliding<"active" | "background">(1);
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        AppState.addEventListener("change", (state) => {
          if (state === "active") {
            suspended = false;
            Queue.offerUnsafe(changes, "active");
          } else if (state === "background") {
            Queue.offerUnsafe(changes, "background");
          }
        }),
      ),
      (subscription) => Effect.sync(() => subscription.remove()),
    );
    // A return to the foreground interrupts the pending pause.
    yield* Stream.fromQueue(changes).pipe(
      Stream.switchMap((state) =>
        Stream.fromEffect(
          state === "active"
            ? registry.setSuspended(false)
            : Effect.sleep(`${BACKGROUND_GRACE_MS} millis`).pipe(
                Effect.andThen(
                  Effect.sync(() => {
                    suspended = true;
                  }),
                ),
                Effect.andThen(registry.setSuspended(true)),
              ),
        ),
      ),
      Stream.runDrain,
      Effect.forkScoped,
    );
  }),
);
