import * as NodeSqlite from "node:sqlite";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import * as DesktopConfig from "../app/DesktopConfig.ts";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import * as DesktopHomeOwner from "./DesktopHomeOwner.ts";

const withTempHome = <A, E>(
  run: (
    userdata: string,
  ) => Effect.Effect<
    A,
    E,
    DesktopEnvironment.DesktopEnvironment | FileSystem.FileSystem | Path.Path
  >,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-desktop-home-owner-" });
    yield* fs.makeDirectory(`${home}/userdata`, { recursive: true });
    return yield* run(`${home}/userdata`).pipe(
      Effect.provide(
        DesktopEnvironment.layer({
          dirname: "/repo/apps/desktop/src",
          homeDirectory: home,
          platform: "linux",
          processArch: "x64",
          appVersion: "0.0.0",
          appPath: "/repo",
          isPackaged: true,
          resourcesPath: "/missing/resources",
          runningUnderArm64Translation: false,
        }).pipe(
          Layer.provide(
            Layer.mergeAll(NodeServices.layer, DesktopConfig.layerTest({ T3CODE_HOME: home })),
          ),
        ),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer));

describe("DesktopHomeOwner.awaitHomeOwnershipRelease", () => {
  it.effect("waits for a shutting-down owner to release the lock, then gives up", () =>
    withTempHome((userdata) =>
      Effect.gen(function* () {
        assert.isTrue(yield* DesktopHomeOwner.awaitHomeOwnershipRelease());

        const lock = new NodeSqlite.DatabaseSync(`${userdata}/server-owner.sqlite`);
        lock.exec("BEGIN EXCLUSIVE;");
        const released = yield* Effect.forkChild(DesktopHomeOwner.awaitHomeOwnershipRelease());
        yield* TestClock.adjust("5 seconds");
        lock.close();
        yield* TestClock.adjust("1 second");
        assert.isTrue(yield* Fiber.join(released));

        const held = new NodeSqlite.DatabaseSync(`${userdata}/server-owner.sqlite`);
        held.exec("BEGIN EXCLUSIVE;");
        const owned = yield* Effect.forkChild(DesktopHomeOwner.awaitHomeOwnershipRelease());
        yield* TestClock.adjust("1 minute");
        assert.isFalse(yield* Fiber.join(owned));
        held.close();
      }),
    ),
  );
});

describe("DesktopHomeOwner after ~/.t3 moved to ~/.catcode", () => {
  it.effect("sees a server that holds the home through the old spelling", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const person = yield* fs.makeTempDirectoryScoped({ prefix: "t3-desktop-person-" });
      yield* fs.makeDirectory(`${person}/.t3/userdata`, { recursive: true });
      // A server started on ~/.t3 before the move holds the lock and wrote its record there.
      const held = new NodeSqlite.DatabaseSync(`${person}/.t3/userdata/server-owner.sqlite`);
      held.exec("BEGIN EXCLUSIVE;");
      yield* fs.writeFileString(
        `${person}/.t3/userdata/server-runtime.json`,
        JSON.stringify({ pid: process.pid, port: 3790, serverVersion: "1.12.3" }),
      );
      const seen = yield* Effect.gen(function* () {
        const { stateDir } = yield* DesktopEnvironment.DesktopEnvironment;
        const owned = yield* Effect.forkChild(DesktopHomeOwner.awaitHomeOwnershipRelease());
        yield* TestClock.adjust("1 minute");
        const released = yield* Fiber.join(owned);
        return { stateDir, released, owner: yield* DesktopHomeOwner.readLiveHomeOwner() };
      }).pipe(
        Effect.provide(
          DesktopEnvironment.layer({
            dirname: "/repo/apps/desktop/src",
            homeDirectory: person,
            platform: "linux",
            processArch: "x64",
            appVersion: "0.0.0",
            appPath: "/repo",
            isPackaged: true,
            resourcesPath: "/missing/resources",
            runningUnderArm64Translation: false,
          }).pipe(Layer.provide(Layer.mergeAll(NodeServices.layer, DesktopConfig.layerTest({})))),
        ),
      );
      held.close();
      assert.equal(seen.stateDir, `${person}/.catcode/userdata`);
      assert.equal(yield* fs.readLink(`${person}/.t3`), ".catcode");
      assert.isFalse(seen.released);
      assert.deepStrictEqual(
        seen.owner,
        Option.some({ pid: process.pid, port: 3790, serverVersion: "1.12.3" }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
