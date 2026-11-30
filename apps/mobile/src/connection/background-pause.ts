import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AppState } from "react-native";

import {
  onStayConnectedEnd,
  releaseStayConnected,
  stayConnectedHolding,
} from "./stay-connected-native";

/**
 * Catgirl Code: how long connections stay up in the background before every connection and SSH
 * session closes (notifications come through the relay). With "Stay connected" on (Android), a
 * foreground service holds them instead, and the end of its window closes them.
 */
export const BACKGROUND_GRACE_MS = 60_000;

let suspended = false;

/** True while the app's connections are paused for the background. */
export function connectionsSuspended(): boolean {
  return suspended;
}

type BackgroundChange = "active" | "background" | "window-ended";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
    const changes = yield* Queue.sliding<BackgroundChange>(1);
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
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        onStayConnectedEnd((reason) => {
          // A service that could not start leaves the grace below in charge.
          if (reason !== "failed") Queue.offerUnsafe(changes, "window-ended");
        }),
      ),
      (remove) => Effect.sync(remove),
    );
    const suspend = Effect.sync(() => {
      suspended = true;
    }).pipe(Effect.andThen(registry.setSuspended(true)));
    // A return to the foreground interrupts the pending pause.
    yield* Stream.fromQueue(changes).pipe(
      Stream.switchMap((change) =>
        Stream.fromEffect(
          change === "active"
            ? registry.setSuspended(false)
            : change === "window-ended"
              ? suspend.pipe(Effect.ensuring(Effect.sync(releaseStayConnected)))
              : Effect.sleep(`${BACKGROUND_GRACE_MS} millis`).pipe(
                  Effect.andThen(
                    Effect.suspend(() => (stayConnectedHolding() ? Effect.void : suspend)),
                  ),
                ),
        ),
      ),
      Stream.runDrain,
      Effect.forkScoped,
    );
  }),
);
