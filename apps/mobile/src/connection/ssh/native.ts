import {
  errorDisplayMessage,
  resolveMarkedText,
  type MarkedText,
} from "@t3tools/client-runtime/errors";
import { requireOptionalNativeModule } from "expo";
import { mSource, msg, type M } from "gt-react-native";

export interface SshPublicKey {
  readonly line: string;
  readonly fingerprint: string;
  /** Set when the key is an entry of the system KeyChain instead of a key made in the app. */
  readonly keychainAlias?: string | null;
}

export interface SshKnownHost {
  readonly line: string;
  readonly names: ReadonlyArray<string>;
  readonly keyType: string;
  readonly fingerprint: string;
}

export interface SshHop {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly hostKeyAlias: string | null;
}

export interface SshHostKeyRejection {
  readonly status: "host-key-rejected";
  readonly host: string;
  readonly port: number;
  readonly knownHostsName: string;
  readonly keyType: string;
  readonly fingerprint: string;
  readonly knownHostsLine: string;
  /** known_hosts already holds a different key under this name. */
  readonly changed: boolean;
}

export type SshConnectResult =
  | { readonly status: "connected"; readonly sessionId: string }
  | SshHostKeyRejection;

export interface SshExecResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export type SettingsExportResult =
  | { readonly status: "cancelled" }
  /** `sshKey` is false when no SSH key went into the file. */
  | { readonly status: "saved"; readonly name: string; readonly sshKey: boolean };

export type SettingsPickResult =
  | { readonly status: "cancelled" }
  | { readonly status: "picked"; readonly id: string; readonly name: string };

/** A settings file after its passphrase opened it. `app` is the app's own JSON part. */
export interface OpenedSettingsFile {
  readonly key: SshPublicKey | null;
  readonly config: string | null;
  readonly knownHosts: ReadonlyArray<SshKnownHost>;
  readonly app: string | null;
}

/** `modules/t3-ssh`. The private key stays native; failures reject with an `ERR_SSH_*` code. */
export interface SshNative {
  getPublicKey(): Promise<SshPublicKey | null>;
  createKey(comment: string): Promise<SshPublicKey>;
  /** Opens Android's picker of KeyChain keys and signs in with the one picked; null if none was. */
  chooseKeychainKey(comment: string): Promise<SshPublicKey | null>;
  deleteKey(): Promise<void>;
  readConfig(): Promise<string>;
  writeConfig(text: string): Promise<void>;
  listKnownHosts(): Promise<ReadonlyArray<SshKnownHost>>;
  trustHostKey(line: string): Promise<void>;
  forgetHostKey(line: string): Promise<void>;
  connect(hops: ReadonlyArray<SshHop>): Promise<SshConnectResult>;
  exec(
    sessionId: string,
    command: string,
    stdin: string,
    timeoutMs: number,
  ): Promise<SshExecResult>;
  forward(sessionId: string, remotePort: number): Promise<number>;
  isOpen(sessionId: string): boolean;
  close(sessionId: string): Promise<void>;
  /** Encrypts the SSH state and `app` with `passphrase`, then asks the system where to save. */
  exportSettings(passphrase: string, app: string, fileName: string): Promise<SettingsExportResult>;
  /** Asks the system for a file. Rejects with an `ERR_SETTINGS_*` code when it is not ours. */
  pickSettingsFile(): Promise<SettingsPickResult>;
  openSettingsFile(id: string, passphrase: string): Promise<OpenedSettingsFile>;
  /** `add` keeps what this device has; only `replace` overwrites a key or a config. */
  importSshSettings(
    id: string,
    key: "skip" | "add" | "replace",
    config: "skip" | "add" | "replace",
    knownHosts: "skip" | "add",
  ): Promise<{
    readonly keyImported: boolean;
    readonly configImported: boolean;
    readonly knownHostsAdded: number;
    readonly knownHostsKept: number;
    /** The file's key is this KeyChain entry, which Android has not let this app use yet. */
    readonly keychainToChoose: string | null;
  }>;
  closeSettingsFile(id: string): Promise<void>;
}

/** Null where the platform has no SSH module (iOS). */
export const sshNative = requireOptionalNativeModule<SshNative>("T3Ssh");

export function sshErrorCode(cause: unknown): string | null {
  return typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    typeof cause.code === "string"
    ? cause.code
    : null;
}

export const SSH_AUTH_FAILURE: MarkedText = [
  msg`The host did not accept this device's SSH key. Add the key from Settings > SSH to its ${{ file: "authorized_keys" }}.`,
];
export const SSH_NO_KEY_FAILURE: MarkedText = [msg("Create an SSH key in Settings > SSH first.")];

/** What a person can act on, for the errors the native module names; null for the others. */
function sshFailureText(cause: unknown): MarkedText | null {
  switch (sshErrorCode(cause)) {
    case "ERR_SSH_AUTH":
      return SSH_AUTH_FAILURE;
    case "ERR_SSH_NO_KEY":
      return SSH_NO_KEY_FAILURE;
    default:
      return null;
  }
}

/** Why an SSH action failed, in the language `resolve` gives. */
export function sshFailureMessage(cause: unknown, resolve: M = mSource): string {
  const text = sshFailureText(cause);
  if (text !== null) return resolveMarkedText(text, resolve);
  return errorDisplayMessage(cause, resolve) ?? String(cause);
}
