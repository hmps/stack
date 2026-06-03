import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import { branchName, type BranchName } from "../domain/model.ts";

export type Trunk = "dev" | "main" | "master";

export const trunks: ReadonlyArray<Trunk> = ["dev", "main", "master"];

const stripOrigin = (ref: string): string =>
  ref.startsWith("origin/") ? ref.slice("origin/".length) : ref;

/**
 * Detect the repository's default branch using a git command runner.
 *
 * Tried in order of preference, each falling through on failure:
 *   1. `git config --get stack.trunk` (explicit per-repo override)
 *   2. `git symbolic-ref --short refs/remotes/origin/HEAD` (the clone's default)
 *   3. first of `main`, `master`, `dev` that exists locally
 *   4. `"main"`
 *
 * Never fails: if every probe is unavailable it resolves to `"main"`, so the
 * caller can build a config without a Layer dependency on Git.
 */
export const detectDefaultBranch = <E>(
  git: (args: ReadonlyArray<string>) => Effect.Effect<string, E>,
): Effect.Effect<string> =>
  Effect.gen(function* () {
    // Explicit per-repo override (`git config stack.trunk <branch>`) wins over
    // auto-detection: it pins the primary trunk regardless of a stale
    // origin/HEAD, a custom default name, or a multi-trunk layout.
    const configured = yield* git(["config", "--get", "stack.trunk"]).pipe(
      Effect.map((out) => out.trim()),
      Effect.orElseSucceed(() => ""),
    );
    if (configured) return configured;

    // The clone's recorded default branch (origin/HEAD).
    const symbolic = yield* git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]).pipe(
      Effect.map((out) => stripOrigin(out.trim())),
      Effect.orElseSucceed(() => ""),
    );
    if (symbolic) return symbolic;

    // Last resort when origin/HEAD is unreadable: guess by convention.
    for (const name of ["main", "master", "dev"]) {
      const exists = yield* git(["rev-parse", "--verify", "--quiet", `refs/heads/${name}`]).pipe(
        Effect.map(() => true),
        Effect.orElseSucceed(() => false),
      );
      if (exists) return name;
    }

    return "main";
  });

/**
 * Build the ordered trunk list from the detected default branch: detected
 * first, then the well-known trunk names, deduped. `trunks[0]` is the primary
 * trunk used as the status root and the `git switch` target after merge/undo.
 */
export const resolveTrunks = (detected: string): ReadonlyArray<string> =>
  Array.from(new Set([detected, "main", "master", "dev"].filter(Boolean)));

export interface StackConfigService {
  readonly root: string;
  readonly store: string;
  readonly journal: string;
  readonly trunks: ReadonlyArray<BranchName>;
  readonly githubConcurrency: number;
  readonly githubWaitIntervalMillis: number;
}

export class StackConfig extends Context.Service<StackConfig, StackConfigService>()(
  "@stack/Config",
) {
  static readonly layer = (opts: {
    root: string;
    store?: string;
    journal?: string;
    trunks?: ReadonlyArray<string>;
    githubConcurrency?: number;
    githubWaitIntervalMillis?: number;
  }) =>
    Layer.effect(
      StackConfig,
      Effect.gen(function* () {
        const path = yield* Path.Path;
        return StackConfig.of({
          root: opts.root,
          store: opts.store ?? path.join(opts.root, ".git", "stack", "state.json"),
          journal: opts.journal ?? path.join(opts.root, ".git", "stack", "undo.json"),
          trunks: (opts.trunks ?? trunks).map((name) => branchName(name)),
          githubConcurrency: opts.githubConcurrency ?? 4,
          githubWaitIntervalMillis: opts.githubWaitIntervalMillis ?? 5_000,
        });
      }),
    );
}
