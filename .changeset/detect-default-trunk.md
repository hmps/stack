---
"@kitlangton/stack": patch
---

Detect the repository's default branch instead of hardcoding `dev` as the primary trunk. The primary trunk now comes from `git config stack.trunk` if set, otherwise `origin/HEAD` (falling back to the first local `main`/`master`/`dev`, then `main`), so repos that merge to `main` with no `dev` branch get the correct status root, and `doctor` no longer warns about recognized-but-unused trunks. Set `git config stack.trunk <branch>` to pin it for a custom default or a stale `origin/HEAD`.

Also fix `merge` and `undo` to switch back to the trunk the stack is actually rooted on after applying, rather than the repo's primary trunk — so repos with more than one trunk land on the right branch. Repos on `dev` or `master` keep working unchanged.
