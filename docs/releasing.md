# Releasing

In the master checkout, the only one that pushes to GitHub:

```sh
npm run release-notes:catchup -- -Version X.Y.Z   # HISTORY.md: the new entry
git commit -am "docs(history): add X.Y.Z"         # review it first
npm version X.Y.Z -m "chore(release): %s"         # sets the version, commits, tags vX.Y.Z
git push github main --follow-tags
```

The version lives in `package.json` (`npm version` keeps `package-lock.json`
in step); the page shows it under **About**. `npm version` refuses a dirty
tree and a version without its `## vX.Y.Z` entry in `HISTORY.md`. After the
latter, `git restore package.json package-lock.json` takes the number back.

The pushed tag starts `.github/workflows/release.yml`. It runs
`npm run check`, puts the page on GitHub Pages, and makes the GitHub release:
the entry as its text, the page as `KrimsKramsBoxMaker.html`. **Run workflow**
on the Actions tab updates only the website, from `main`.

Set up once in the repository's settings: **Pages**, source "GitHub Actions";
**Environments**, `github-pages`, deployment rules for the branch `main` and
the tag pattern `v*` (by default a tag may not deploy).

## Release notes

`npm run release-notes:catchup` drives Claude over the commits since the last
`vX.Y.Z` tag and writes the entry of the version `-Version` names, and the
entry of any tagged release that lacks one (`-All`: every one). The prompts
are `docs/CREATE-RELEASE-NOTES.md` and `docs/RELEASE-NOTES-QUOTE.md`, which
ends the entry with one movie quote (`-NoQuote` skips it). Claude never
commits. A clone without tags runs `git fetch --tags` first.
