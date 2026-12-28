// Catgirl Connect version 2, English only: upstream's catalogs stay untouched.
import type {
  ConnectRefreshProblem,
  ConnectServiceChange,
} from "@t3tools/contracts/connectService";

import { CONNECT_DIAGNOSTICS_LABELS } from "./connectDocument.ts";

export function connectRefreshProblemText(problem: ConnectRefreshProblem): string {
  switch (problem) {
    case "unreachable":
      return "Could not refresh: the service did not answer. The last settings it sent stay in use.";
    case "expired":
      return "Could not refresh: the service's document has expired. The last settings it sent stay in use.";
    case "invalid":
      return "Could not refresh: the service's document failed its check. The last settings it sent stay in use.";
  }
}

const quoted = (value: string | undefined) => (value ? `"${value}"` : "none");

/** A line about a new key, without its two fingerprints, for screens that show them as emoji. */
export function connectKeyChangeText(change: ConnectServiceChange): string | null {
  switch (change.kind) {
    case "key-rotated":
      return "Signing key rotated, endorsed by the old one.";
    case "identity-trusted":
      return "New identity trusted on this device.";
    default:
      return null;
  }
}

/** One line of "Recent changes". */
export function connectChangeText(change: ConnectServiceChange): string {
  const offer = change.diagnostics ? CONNECT_DIAGNOSTICS_LABELS[change.diagnostics].noun : "";
  switch (change.kind) {
    case "name":
      return `Name changed from ${quoted(change.from)} to ${quoted(change.to)}.`;
    case "contact":
      return `Operator contact changed to ${change.to ?? "none"}.`;
    case "privacy":
      return `Privacy policy changed to ${change.to ?? "none"}.`;
    case "sign-in":
      return "Sign-in values changed.";
    case "hosted-app":
      return change.to
        ? `Hosted app changed to ${change.to}.`
        : "Hosted app removed: machines sign in with a code.";
    case "offer-added":
      return `Now offers to receive ${offer.toLowerCase()} at ${change.to ?? "?"}. Off until you turn it on.`;
    case "offer-removed":
      return `No longer offers to receive ${offer.toLowerCase()}.`;
    case "offer-changed":
      return `${offer} address changed to ${change.to ?? "?"}.`;
    case "key-rotated":
      return `Signing key rotated, endorsed by the old one: ${change.from ?? "?"} → ${change.to ?? "?"}.`;
    case "identity-trusted":
      return `New identity trusted on this device: ${change.from ?? "?"} → ${change.to ?? "?"}.`;
  }
}
