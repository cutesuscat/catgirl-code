// Catgirl Code: the one place that says where this fork's builds come from and how they are
// numbered. Apps and servers fetch, offer and compare builds through here, never through T3 Code's
// releases or its npm package. Plain TypeScript with no imports: build scripts load it directly.

/** The GitHub repository whose releases hold this fork's builds. Rename it here and nowhere else. */
export const CATGIRL_RELEASE_REPOSITORY = "cutesuscat/catgirl-code";

/** The server's command, its executable and the start of its release archives' names. */
export const CATGIRL_COMMAND = "catcode";
/** Links to `catcode` beside it, the way `python` points at `python3`. Text never uses them. */
export const CATGIRL_COMMAND_ALIASES = ["catgirlcode", "catgirl-code"] as const;
/** Set to 0 for the installer, `catcode install` or `catcode update` to make no aliases. */
export const CATGIRL_COMMAND_ALIASES_ENV = "T3CODE_INSTALL_ALIASES";
/** T3 Code's command. Its launchers are left alone; only programs that run it still look for it. */
export const LEGACY_COMMAND = "t3";
/** The folder in a person's home that holds the server's state, unless T3CODE_HOME names another. */
export const CATGIRL_HOME_DIR = ".catcode";
/** T3 Code's folder for the same state. An older one is moved and left as a link (catgirlHome.ts). */
export const LEGACY_HOME_DIR = ".t3";

/**
 * The T3 Code release this source is based on. Move it when the fork moves to a newer one; when
 * leaving an x.y.0 release, add it to ZERO_PATCH_BASES below.
 */
export const CATGIRL_UPSTREAM_VERSION = "0.1.13";
/** Which Catgirl Code build of that release this is. Starts at 1; raise it for every release. */
export const CATGIRL_BUILD = 2;

export const CATGIRL_RELEASES_PAGE_URL = `https://github.com/${CATGIRL_RELEASE_REPOSITORY}/releases`;
/** The newest release: the Mac app, the Android app and the server's installer. */
export const CATGIRL_LATEST_RELEASE_URL = `${CATGIRL_RELEASES_PAGE_URL}/latest`;
/** Where a person reports a problem with this fork. */
export const CATGIRL_ISSUES_URL = `https://github.com/${CATGIRL_RELEASE_REPOSITORY}/issues`;
/** What this fork is, for a person who meets its name somewhere. */
export const CATGIRL_README_URL = `https://github.com/${CATGIRL_RELEASE_REPOSITORY}#readme`;
/** What the apps and servers send, and to whom. Published outside the repository. */
export const CATGIRL_PRIVACY_POLICY_URL = "https://slop.ie/catgirl-code/privacy/";
/** Each release carries its own installer, so `latest` always installs the newest server. */
export const CATGIRL_INSTALL_SCRIPT_URL = `${CATGIRL_RELEASES_PAGE_URL}/latest/download/install.sh`;
export const CATGIRL_INSTALL_COMMAND = `curl -fsSL ${CATGIRL_INSTALL_SCRIPT_URL} | sh`;

const UPSTREAM_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
/** Builds per T3 Code release: the build takes the last three digits of the patch number. */
const BUILDS_PER_RELEASE = 1000;

/**
 * Build `build` of T3 Code `major.minor.patch` is `major.minor.(patch*1000+build)`: 0.1.12 build 5
 * is 0.1.12005. It orders above T3 Code's own release and every earlier build. On an x.y.0 release
 * builds read x.y.1, x.y.2...; ZERO_PATCH_BASES shows them as letter versions.
 */
export function catgirlVersion(upstreamVersion: string, build: number): string {
  const match = UPSTREAM_VERSION.exec(upstreamVersion);
  if (match === null) {
    throw new RangeError(`'${upstreamVersion}' is not a T3 Code release version.`);
  }
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (!Number.isInteger(build) || build < 1) {
    throw new RangeError(`A Catgirl Code build number starts at 1, not ${build}.`);
  }
  if (build >= BUILDS_PER_RELEASE) {
    throw new RangeError(
      `A T3 Code release has at most ${BUILDS_PER_RELEASE - 1} Catgirl Code builds.`,
    );
  }
  return `${major}.${minor}.${patch * BUILDS_PER_RELEASE + build}`;
}

/** The version of this source: what a release is tagged, and what its apps and server report. */
export const CATGIRL_VERSION = catgirlVersion(CATGIRL_UPSTREAM_VERSION, CATGIRL_BUILD);

/**
 * Builds 1 to 4 (0.1.12a to 0.1.12d) were numbered `1.12.<build>` before the current scheme.
 * They are read as those builds, and ordered below every build numbered since.
 */
const LEGACY_VERSION = /^1\.12\.([1-4])$/;
const LEGACY_UPSTREAM_VERSION = "0.1.12";

/**
 * T3 Code x.y.0 releases the fork was based on before the current one. Their builds' numbers
 * (x.y.1, x.y.2, ...) are read as Catgirl Code builds; T3 Code's own x.y.<n> then reads as one
 * too, which only changes how it is shown. The current release is included by itself.
 */
const ZERO_PATCH_BASES: ReadonlyArray<string> = [];
const zeroPatchBases = new Set(
  CATGIRL_UPSTREAM_VERSION.endsWith(".0")
    ? [...ZERO_PATCH_BASES, CATGIRL_UPSTREAM_VERSION]
    : ZERO_PATCH_BASES,
);

/** A Catgirl Code version's parts, or `undefined` for anything else, such as a T3 Code version. */
export function parseCatgirlVersion(
  version: string,
  zeroPatchReleases: ReadonlySet<string> = zeroPatchBases,
): { readonly upstreamVersion: string; readonly build: number } | undefined {
  const text = version.trim();
  const legacy = LEGACY_VERSION.exec(text);
  if (legacy !== null)
    return { upstreamVersion: LEGACY_UPSTREAM_VERSION, build: Number(legacy[1]) };
  const match = UPSTREAM_VERSION.exec(text);
  if (match === null) return undefined;
  const combined = Number(match[3]);
  const build = combined % BUILDS_PER_RELEASE;
  if (combined < BUILDS_PER_RELEASE) {
    // T3 Code's own patch numbers stay below 1000, as do builds on an x.y.0 release.
    const base = `${match[1]}.${match[2]}.0`;
    return combined > 0 && zeroPatchReleases.has(base)
      ? { upstreamVersion: base, build }
      : undefined;
  }
  if (build === 0) return undefined;
  const patch = Math.floor(combined / BUILDS_PER_RELEASE);
  return { upstreamVersion: `${match[1]}.${match[2]}.${patch}`, build };
}

/**
 * `version` as it orders against today's numbers: a build numbered the old way (1.12.4) becomes
 * its current number (0.1.12004); anything else is returned as it is. Compare versions that may
 * come from an older Catgirl Code build through this, never raw.
 */
export function orderableVersion(version: string): string {
  const legacy = LEGACY_VERSION.exec(version.trim());
  return legacy === null ? version : catgirlVersion(LEGACY_UPSTREAM_VERSION, Number(legacy[1]));
}

/**
 * The T3 Code release a build's code is, for rules written against T3 Code's numbers, such as
 * which provider versions a release supports. A T3 Code version is returned as it is.
 */
export function upstreamVersionOf(version: string): string {
  return parseCatgirlVersion(version)?.upstreamVersion ?? version;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const LETTER_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)([a-z]{1,3})$/;
// Counted as spreadsheet columns are: 1 is a, 26 is z, 27 is aa.
const buildLetters = (build: number): string =>
  build === 0 ? "" : buildLetters(Math.floor((build - 1) / 26)) + LETTERS[(build - 1) % 26];

/**
 * A Catgirl Code version in both forms, given either: the plain number every comparison uses
 * (`0.1.12005`) and the letter version people see (`0.1.12e`: the T3 Code release, then the build
 * as letters, so build 2 is `0.1.12b`). `undefined` for anything else, such as T3 Code's own.
 * The builds numbered the old way keep their old plain numbers (`0.1.12d` is `1.12.4`).
 */
export function catgirlVersionForms(
  version: string,
): { readonly version: string; readonly letterVersion: string } | undefined {
  const text = version.trim().replace(/^v/, "");
  const lettered = LETTER_VERSION.exec(text);
  if (lettered === null) {
    const parts = parseCatgirlVersion(text);
    if (parts === undefined) return undefined;
    return { version: text, letterVersion: `${parts.upstreamVersion}${buildLetters(parts.build)}` };
  }
  const [, major = "", minor = "", patch = "", letters = ""] = lettered;
  const build = [...letters].reduce((total, letter) => total * 26 + LETTERS.indexOf(letter) + 1, 0);
  const upstreamVersion = `${Number(major)}.${Number(minor)}.${Number(patch)}`;
  if (upstreamVersion !== `${major}.${minor}.${patch}`) return undefined;
  const legacy = `1.12.${build}`;
  let plain: string;
  if (upstreamVersion === LEGACY_UPSTREAM_VERSION && LEGACY_VERSION.test(legacy)) plain = legacy;
  else {
    try {
      plain = catgirlVersion(upstreamVersion, build);
    } catch {
      return undefined;
    }
  }
  return parseCatgirlVersion(plain)?.upstreamVersion === upstreamVersion
    ? { version: plain, letterVersion: `${upstreamVersion}${letters}` }
    : undefined;
}

/** What a person is shown for `version`: a Catgirl Code build's letter version, anything else as it is. */
export function displayVersion(version: string): string;
export function displayVersion(version: string | null | undefined): string | null | undefined;
export function displayVersion(version: string | null | undefined): string | null | undefined {
  if (version === null || version === undefined) return version;
  return catgirlVersionForms(version)?.letterVersion ?? version;
}

/** This source's version as people see it, such as 0.1.12a: release titles, file names, About. */
export const CATGIRL_LETTER_VERSION = displayVersion(CATGIRL_VERSION);

// Written in two parts: the builds rename T3 Code's name wherever it appears whole, and this
// sentence has to keep saying whose fork this is.
const UPSTREAM_NAME = ["T3", "Code"].join(" ");
/** What tells a person this is not T3 Code. Its trademark policy asks a published fork to say so. */
export const CATGIRL_FORK_NOTICE = `Catgirl Code is an unofficial fork of ${UPSTREAM_NAME}, based on ${UPSTREAM_NAME} ${CATGIRL_UPSTREAM_VERSION}. It is not affiliated with, endorsed by or supported by T3 Tools, Inc.`;
