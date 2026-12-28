import * as ClientState from "@t3tools/client-runtime/state/client-state";
import { Connection } from "@t3tools/client-runtime/connection";
import { ClientCapabilities } from "@t3tools/client-runtime/platform";
import { ShellSnapshotLoader } from "@t3tools/client-runtime/state/shell";
import { PullRequestDiffLoader } from "@t3tools/client-runtime/state/pull-requests";
import {
  BoundedThreadSnapshotLoader,
  ThreadHistoryController,
} from "@t3tools/client-runtime/state/threads";
import { Platform } from "react-native";
import * as Layer from "effect/Layer";
import * as Atom from "effect/reactivity/Atom";

import type { FoundationHotModule } from "../lib/foundation-fast-refresh";
import { hotSwappableAtomRuntime } from "../lib/hot-swappable-atom-runtime";
import * as Runtime from "../lib/runtime";
import { appAtomRegistry } from "../state/atom-registry";
import * as BackgroundActivity from "./background-activity";
import * as BackgroundPause from "./background-pause";
import * as ConnectOrdering from "./connect-ordering";
import * as ConnectionPlatform from "./platform";

declare const module: { readonly hot?: FoundationHotModule } | undefined;

const layerProvidedConnectionPlatform = ConnectionPlatform.layer.pipe(Layer.provide(Runtime.layer));

const layerSnapshotLoader = Layer.mergeAll(
  PullRequestDiffLoader.layer,
  BoundedThreadSnapshotLoader.layer,
  ShellSnapshotLoader.layer,
  ThreadHistoryController.layer,
  Layer.succeed(ClientCapabilities.TimelineHistoryGaps, true),
);

// The sessions' config subscription options; the server config state reuses that subscription.
const serverConfigOptions = {
  omitKeybindings: true,
  sparseSettings: true,
  usageLimitSources: true,
  hostPressure: true,
  usageLimitsCommand: true,
  providerCatalogsOnDemand: true,
  providerCatalogDigests: true,
  providerStatusDeltas: true,
  modelCapabilityProfiles: true,
};

const layerClientState = ClientState.layer();

type ConnectionLayerSource =
  | typeof layerClientState
  | typeof Connection.layer
  | typeof layerSnapshotLoader
  | typeof Runtime.layer
  | typeof ConnectionPlatform.layer
  | typeof BackgroundActivity.layerObserver
  | typeof BackgroundActivity.layerReporter
  | typeof BackgroundPause.layer
  | typeof ConnectOrdering.layer;

const layerProvidedClientConnection = layerClientState.pipe(
  Layer.provideMerge(layerSnapshotLoader),
  Layer.provideMerge(
    Connection.layerWithOptions({
      routeOrder: Platform.OS === "android" ? "saved" : "responsive",
      ...serverConfigOptions,
      // Catgirl Code: pings every 25 s (relaxedPings) instead of upstream's 10 s pingInterval.
      relaxedPings: true,
    }),
  ),
  Layer.provideMerge(
    Layer.mergeAll(
      Runtime.layer,
      layerProvidedConnectionPlatform,
      BackgroundActivity.layerObserver,
      // Catgirl Code: cold starts and resumes connect machines in order of importance.
      ConnectOrdering.layer,
    ),
  ),
);

const layerConnection = Layer.mergeAll(
  BackgroundActivity.layerReporter,
  BackgroundPause.layer,
).pipe(Layer.provideMerge(layerProvidedClientConnection));

export const connectionAtomRuntime: Atom.AtomRuntime<
  Layer.Success<ConnectionLayerSource>,
  Layer.Error<ConnectionLayerSource>
> = hotSwappableAtomRuntime({
  id: "t3.mobile.connection-runtime",
  hotModule: typeof module === "undefined" ? undefined : module.hot,
  registry: appAtomRegistry,
  layer: layerConnection,
});
