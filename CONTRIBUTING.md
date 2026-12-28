# Contributing to KrimsKramsBoxMaker

Thank you for helping.

## How to contribute

- Open an issue first for anything larger than a small fix, so the approach
  can be agreed on.
- Set up as the README's "Development" says. `npm ci` turns on the git hooks.
- Run `npm run check` before you push: types, lint, tests, clippy, the Rust tests,
  the page tests in Chromium and the content guard. A change comes with its test and its doc
  (`docs/geometry.md` for the dimensions, the README for what a user sees).
- Pull requests are squash-merged: the pull request title becomes the commit
  message, so write it as a
  [Conventional Commit](https://www.conventionalcommits.org/) of at most 72
  characters, for example `fix(lid): keep the rim above the lip`.

## Commit messages

Conventional Commits in plain English: `<type>(<scope>): <summary>`, a type
of feat, fix, perf, refactor, test, docs, build, ci, chore, style or revert,
an optional lower-case scope, an imperative summary, the whole subject at
most 72 characters and without a closing period. A blank line, then a body
that says what changed and why. No session trailer and no claude.ai link.
The commit-msg hook (`scripts/check-commit-msg.mjs`, rule in
`scripts/lib/commit-message.mjs`) checks it.

## Checkouts and pushes

`main` is a straight line: branches are combined by rebasing onto `main` and
a fast-forward, never with a merge commit. GitHub's ruleset on `main` refuses
a force push, a deletion and a merge commit; only the maintainer can bypass it.

A contributor's clone is **plain**: its pushes run the pre-push hook's
no-merge check and `npm run check`. The maintainer keeps more checkouts:

- **The master** is the only checkout that publishes. It is marked by
  `KRIMSKRAMSBOXMAKER_CHECKOUT_ROLE=master` in its gitignored `.env.local`
  (`npm run guard-master` writes it and turns the hooks on). It pushes only
  `main` and release tags (`v<semver>`) to its remote `github`:
  `git push github main`. It builds nothing then: every pushed commit must
  carry the public identity (`scripts/lib/identity.mjs`) and a message by the
  rule, no merge commit, and every tracked file passes the content guard.
- **A work folder**'s `origin` is the master's path, with a push URL that
  leads nowhere (`git remote set-url --push origin no-push-pull-from-the-master`),
  so the master fetches its branch instead. It pushes only to a sibling work
  folder, after the identity, the message rule, the no-merge check and
  `npm run check`.

Nothing pushes into the master, not even by its path: a push whose remote is
a local path to a marked master is refused for every checkout.

`node scripts/checkout-role.mjs role` prints a checkout's role. The pre-push
hook (`scripts/pre-push.mjs`, decided in `scripts/lib/push-plan.mjs`) refuses
every other push and names the command to use. Never push with
`--no-verify`: fix the finding.

## What the repository holds

Code and text only. The pre-commit hook (`scripts/check-clean.mjs`) refuses
binary files other than the app's icons and the README's pictures, and files
over 512 KiB. `scripts/readme-shots.mjs` makes the pictures
(`npm run readme:media`). Models by others (STL, 3MF, STEP) do not belong
here: tests make the shapes they need.

## License of your contribution

KrimsKramsBoxMaker is licensed under the MIT License ([`LICENSE`](LICENSE)). By
submitting a contribution (a pull request, a patch or any other material sent
for inclusion), you agree that:

1. It is licensed under the MIT License, the same as KrimsKramsBoxMaker, so anyone may
   use it on the terms of [`LICENSE`](LICENSE). You keep your copyright.
2. It is your own work, or you have the right to submit it under the MIT
   License (for example, your employer has agreed, or it is code under a
   license that allows it, which you name in the pull request).
3. To your knowledge it does not infringe the rights of others.

There is no separate agreement to sign.
