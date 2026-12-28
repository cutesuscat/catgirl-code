import { ClientCapabilities, PlatformConnectionSource } from "@t3tools/client-runtime/platform";
import {
  ConnectionBlockedError,
  ConnectionTransientError,
  Wakeups,
} from "@t3tools/client-runtime/connection";
import { managedRelayAccountChanges, managedRelaySessionAtom } from "@t3tools/client-runtime/relay";
import * as Clock from "effect/Clock";
import { translatableDetail } from "@t3tools/client-runtime/errors";
import { msg } from "gt-react-native";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import Constants from "expo-constants";
import * as ExpoCrypto from "expo-crypto";
import * as Network from "expo-network";
import { AppState } from "react-native";

import { authClientMetadata } from "../lib/authClientMetadata";
import * as Runtime from "../lib/runtime";
import * as MobileStorage from "../persistence/mobile-storage";
import { appAtomRegistry } from "../state/atom-registry";
import { mobileApplicationActiveWakeup } from "./app-state-wakeups";
import * as EnvironmentOwnedDataCleanup from "./environment-owned-data-cleanup";
import { createMobileNetworkState } from "./network-state";
import * as ConnectionStorage from "./storage";
import { makeSshGateway } from "./ssh/gateway";
import { sshNative } from "./ssh/native";

// Catgirl Code: Android blocks the network of an app in the background, which reads as offline
// although the device is not. Such readings are ignored, and an offline reading in the first
// seconds after a return is read again before the app says "You are offline".
const RESUME_OFFLINE_RECHECK_MS = 2_000;
let activeSinceMs = 0;
AppState.addEventListener("change", (state) => {
  if (state === "active") activeSinceMs = Date.now();
});

const resumeRecheckWaitMs = () => activeSinceMs + RESUME_OFFLINE_RECHECK_MS - Date.now();

async function readNetworkStateAfterResume(): Promise<Network.NetworkState> {
  const state = await Network.getNetworkStateAsync();
  const waitMs = resumeRecheckWaitMs();
  if (state.isConnected !== false || waitMs <= 0) return state;
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  return Network.getNetworkStateAsync();
}

function addResumeAwareNetworkStateListener(listener: (state: Network.NetworkState) => void) {
  let active = true;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  const subscription = Network.addNetworkStateListener((state) => {
    clearTimeout(recheck);
    if (state.isConnected !== false) return listener(state);
    if (AppState.currentState !== "active") return;
    const waitMs = resumeRecheckWaitMs();
    if (waitMs <= 0) return listener(state);
    recheck = setTimeout(() => {
      void Network.getNetworkStateAsync()
        .then((current) => {
          if (active && (current.isConnected !== false || AppState.currentState === "active")) {
            listener(current);
          }
        })
        .catch(() => undefined);
    }, waitMs);
  });
  return {
    remove: () => {
      active = false;
      clearTimeout(recheck);
      subscription.remove();
    },
  };
}

const mobileNetworkState = createMobileNetworkState({
  getNetworkState: readNetworkStateAfterResume,
  addNetworkStateListener: addResumeAwareNetworkStateListener,
  addAppStateListener: (listener) => AppState.addEventListener("change", listener),
});

const layerConnectivity = mobileNetworkState.layerConnectivity;
const networkPathChanges = mobileNetworkState.networkPathChanges;

const layerWakeups = Wakeups.layer({
  changes: Stream.mergeAll(
    [
      Stream.callback<"application-active-probe" | "application-active-long">((queue) =>
        Effect.acquireRelease(
          Effect.gen(function* () {
            const nowMs = yield* Clock.currentTimeMillis;
            let backgroundedAtMs = AppState.currentState === "background" ? nowMs : null;
            return AppState.addEventListener("change", (state) => {
              if (state === "background") {
                backgroundedAtMs = Date.now();
                return;
              }
              if (state === "active") {
                const wakeup = mobileApplicationActiveWakeup(backgroundedAtMs, Date.now());
                if (wakeup !== null) Queue.offerUnsafe(queue, wakeup);
                backgroundedAtMs = null;
              }
            });
          }),
          (subscription) => Effect.sync(() => subscription.remove()),
        ).pipe(Effect.asVoid),
      ),
      managedRelayAccountChanges(appAtomRegistry).pipe(
        Stream.map(() => "credentials-changed" as const),
      ),
      networkPathChanges,
    ],
    { concurrency: "unbounded" },
  ),
});

const layerCapabilities = Layer.effectContext(
  Effect.gen(function* () {
    const storage = yield* MobileStorage.MobileStorage;
    // Android reaches SSH hosts with its native module; elsewhere the stub below stays.
    const sshGateway =
      sshNative === null
        ? null
        : yield* makeSshGateway({
            native: sshNative,
            httpClient: yield* HttpClient.HttpClient,
            clientMetadata: authClientMetadata(Constants.expoConfig?.version),
            sha256Hex: (text) =>
              ExpoCrypto.digestStringAsync(ExpoCrypto.CryptoDigestAlgorithm.SHA256, text),
          });
    const capabilities = Context.make(
      ClientCapabilities.CloudSession,
      ClientCapabilities.CloudSession.of({
        identity: Effect.sync(() =>
          Option.fromNullishOr(appAtomRegistry.get(managedRelaySessionAtom)),
        ),
        clerkToken: Effect.gen(function* () {
          const session = appAtomRegistry.get(managedRelaySessionAtom);
          if (session === null) {
            return yield* new ConnectionBlockedError({
              reason: "authentication",
              ...translatableDetail(
                msg`Sign in to ${{ product: "T3 Connect" }} to connect this environment.`,
              ),
            });
          }
          const token = yield* session.readClerkToken().pipe(
            Effect.mapError(
              (error) =>
                new ConnectionTransientError({
                  reason: "network",
                  detail: error.message,
                }),
            ),
          );
          if (token === null) {
            return yield* new ConnectionBlockedError({
              reason: "authentication",
              ...translatableDetail(msg`The ${{ product: "T3 Connect" }} session is unavailable.`),
            });
          }
          return token;
        }),
      }),
    ).pipe(
      Context.add(
        ClientCapabilities.PrimaryEnvironmentAuth,
        ClientCapabilities.PrimaryEnvironmentAuth.of({
          bearerToken: Effect.succeedNone,
        }),
      ),
      Context.add(ClientCapabilities.AnalyticsDevice, {
        id: storage.loadOrCreateAnalyticsDeviceId.pipe(Effect.option),
      }),
      Context.add(
        ClientCapabilities.RelayDeviceIdentity,
        ClientCapabilities.RelayDeviceIdentity.of({
          deviceId: storage.loadOrCreateAgentAwarenessDeviceId.pipe(
            Effect.mapError(
              (cause) =>
                new ConnectionTransientError({
                  reason: "remote-unavailable",
                  ...translatableDetail(
                    msg`Could not load the mobile device identity: ${{ cause: String(cause) }}`,
                  ),
                }),
            ),
            Effect.asSome,
          ),
        }),
      ),
      Context.add(
        ClientCapabilities.ClientPresentation,
        ClientCapabilities.ClientPresentation.of({
          metadata: authClientMetadata(Constants.expoConfig?.version),
        }),
      ),
      Context.add(
        ClientCapabilities.SshEnvironmentGateway,
        ClientCapabilities.SshEnvironmentGateway.of({
          provision: Effect.fn("ClientCapabilities.SshEnvironmentGateway.provision")(() =>
            Effect.fail(
              new ConnectionBlockedError({
                reason: "unsupported",
                ...translatableDetail(
                  msg`${{ feature: "SSH" }} environments are only available in the desktop app.`,
                ),
              }),
            ),
          ),
          prepare: Effect.fn("ClientCapabilities.SshEnvironmentGateway.prepare")(() =>
            Effect.fail(
              new ConnectionBlockedError({
                reason: "unsupported",
                ...translatableDetail(
                  msg`${{ feature: "SSH" }} environments are only available in the desktop app.`,
                ),
              }),
            ),
          ),
          disconnect: Effect.fn("ClientCapabilities.SshEnvironmentGateway.disconnect")(
            () => Effect.void,
          ),
        }),
      ),
    );
    return sshGateway === null
      ? capabilities
      : Context.add(capabilities, ClientCapabilities.SshEnvironmentGateway, sshGateway);
  }),
);

const layerPlatformConnectionSource = Layer.succeed(
  PlatformConnectionSource.PlatformConnectionSource,
  PlatformConnectionSource.PlatformConnectionSource.of({
    registrations: Stream.empty,
  }),
);

const layerProvidedConnectionStorage = ConnectionStorage.layer.pipe(Layer.provide(Runtime.layer));
const layerProvidedCapabilities = layerCapabilities.pipe(Layer.provide(Runtime.layer));

type ConnectionPlatformLayerSource =
  | typeof layerProvidedConnectionStorage
  | typeof Runtime.layer
  | typeof layerConnectivity
  | typeof layerWakeups
  | typeof layerProvidedCapabilities
  | typeof layerPlatformConnectionSource
  | typeof EnvironmentOwnedDataCleanup.layer;

export const layer: Layer.Layer<
  Layer.Success<ConnectionPlatformLayerSource>,
  Layer.Error<ConnectionPlatformLayerSource>,
  Layer.Services<ConnectionPlatformLayerSource>
> = Layer.mergeAll(
  layerProvidedConnectionStorage,
  Runtime.layer,
  layerConnectivity,
  layerWakeups,
  layerProvidedCapabilities,
  layerPlatformConnectionSource,
  EnvironmentOwnedDataCleanup.layer,
);
