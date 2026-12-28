// oxlint-disable effecttsgo/node-builtin-import -- Runs the generated reuse check in a real shell.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { assert, describe, it } from "@effect/vitest";
import { DESKTOP_UPDATE_IN_PROGRESS_MARKER_FILE } from "@t3tools/contracts/desktopBootstrap";

import {
  buildRemoteReuseScript,
  buildRemoteT3RunnerScript,
  remoteReuseShellArgs,
} from "./remoteScripts.ts";

const runner = { archiveVersion: "1.2.3" };
const STATE_KEY = "0123456789abcdef";

interface LaunchRecord {
  readonly kind?: string;
  readonly port?: string;
  readonly pid?: number;
  readonly runner?: string;
}

function runReuse(record: LaunchRecord | null, extra: (home: string) => void = () => {}) {
  const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "ssh-reuse-test-"));
  try {
    const bin = NodePath.join(home, "bin");
    NodeFS.mkdirSync(bin);
    const serverPid = String(process.pid);
    // The test process stands in for the recorded server: ps reports the serve command.
    NodeFS.writeFileSync(
      NodePath.join(bin, "ps"),
      `#!/bin/sh
if [ "$*" = "-ww -o args= -p ${serverPid}" ]; then
  printf '/bin/sh run-t3.sh serve --host 127.0.0.1 --port 5999\\n'
  exit 0
fi
PATH=/usr/bin:/bin exec ps "$@"
`,
      { mode: 0o755 },
    );
    // Starting the server binary is what this check exists to avoid.
    NodeFS.writeFileSync(NodePath.join(bin, "catcode"), `#!/bin/sh\ntouch "$HOME/catcode-ran"\n`, {
      mode: 0o755,
    });
    const state = NodePath.join(home, ".catcode/ssh-launch", STATE_KEY);
    NodeFS.mkdirSync(state, { recursive: true });
    NodeFS.mkdirSync(NodePath.join(home, ".catcode/runtime"), { recursive: true });
    if (record !== null) {
      if (record.kind !== undefined) NodeFS.writeFileSync(`${state}/managed`, `${record.kind}\n`);
      if (record.port !== undefined) NodeFS.writeFileSync(`${state}/port`, `${record.port}\n`);
      NodeFS.writeFileSync(`${state}/pid`, `${record.pid ?? serverPid}\n`);
      NodeFS.writeFileSync(
        `${state}/run-t3.sh`,
        record.runner ?? `${buildRemoteT3RunnerScript(runner).replace(/\n+$/u, "")}\n`,
      );
    }
    extra(home);
    const [shell, ...args] = remoteReuseShellArgs(STATE_KEY);
    const result = NodeChildProcess.spawnSync(`/bin/${shell}`, args, {
      input: buildRemoteReuseScript(runner),
      encoding: "utf8",
      timeout: 10_000,
      env: { HOME: home, PATH: `${bin}:/usr/bin:/bin` },
    });
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      catcodeRan: NodeFS.existsSync(NodePath.join(home, "catcode-ran")),
    };
  } finally {
    NodeFS.rmSync(home, { recursive: true, force: true });
  }
}

const live = { kind: "managed", port: "5999" } as const;

describe("remote reuse check", () => {
  it("names a running managed server whose runner is unchanged, without starting the binary", () => {
    const result = runReuse(live);
    assert.strictEqual(result.status, 0, result.stderr);
    assert.deepStrictEqual(JSON.parse(result.stdout), {
      remotePort: 5999,
      serverKind: "managed",
    });
    assert.isFalse(result.catcodeRan);
  });

  const borrowedRecord =
    (pid: number, port: number) =>
    (home: string): void => {
      NodeFS.mkdirSync(NodePath.join(home, ".catcode/userdata"), { recursive: true });
      NodeFS.writeFileSync(
        NodePath.join(home, ".catcode/userdata/server-runtime.json"),
        JSON.stringify({ version: 1, pid, port, origin: `http://127.0.0.1:${port}` }, null, 2),
      );
    };

  it("names a borrowed server, which the client still probes", () => {
    const result = runReuse({ kind: "external", port: "4888" }, borrowedRecord(process.pid, 4888));
    assert.strictEqual(result.status, 0, result.stderr);
    assert.deepStrictEqual(JSON.parse(result.stdout), {
      remotePort: 4888,
      serverKind: "external",
    });
  });

  const declines: ReadonlyArray<[string, LaunchRecord | null, ((home: string) => void)?]> = [
    ["nothing is on record", null],
    ["the record has no port", { kind: "managed" }],
    ["the port is not a number", { kind: "managed", port: "59x9" }],
    ["the kind is unknown", { kind: "", port: "5999" }],
    ["the managed server stopped", { ...live, pid: 999_999_999 }],
    ["a borrowed server has no runtime record", { kind: "external", port: "4888" }],
    [
      "a borrowed server's process is gone",
      { kind: "external", port: "4888" },
      borrowedRecord(999_999_999, 4888),
    ],
    [
      "the runtime record names another port",
      { kind: "external", port: "4888" },
      borrowedRecord(process.pid, 4999),
    ],
    ["the runner changed (a new version: the update path)", { ...live, runner: "old\n" }],
    [
      "an update was deferred, so the launch must ask again",
      live,
      (home) =>
        NodeFS.writeFileSync(`${home}/.catcode/ssh-launch/${STATE_KEY}/update-deferred`, "{}"),
    ],
    [
      "a launch holds the lock",
      live,
      (home) => NodeFS.writeFileSync(`${home}/.catcode/ssh-launch/.launch.lock`, "1\n"),
    ],
    [
      "a desktop update is running",
      live,
      (home) =>
        NodeFS.writeFileSync(
          `${home}/.catcode/runtime/${DESKTOP_UPDATE_IN_PROGRESS_MARKER_FILE}`,
          "{}",
        ),
    ],
  ];
  it.each(declines)("declines when %s", (_why, record, extra) => {
    const result = runReuse(record, extra);
    assert.strictEqual(result.status, 3, `${result.stdout}\n${result.stderr}`);
    assert.strictEqual(result.stdout, "");
    assert.match(result.stderr, /^Not reusable: /u);
    assert.isFalse(result.catcodeRan);
  });
});
