import type { EnvironmentLabelOverrides } from "@t3tools/client-runtime/state/connections";
import * as Atom from "effect/reactivity/Atom";

/** Mirrors the client setting, so the catalog can read it without importing the settings store. */
export const environmentLabelOverridesAtom = Atom.make<EnvironmentLabelOverrides>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("web-environment-label-overrides"),
);
