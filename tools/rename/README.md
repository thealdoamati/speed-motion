# tools/rename

Keeps the code in English.

- `rename.mjs <dictionary.json> [--dry] [--properties]` renames symbols and files from a dictionary, following every import
  (ts-morph). Without `--properties` it renames functions, variables, types and parameters; with it, object keys and members
  (the data contract). A rename that would clash with a name in the same scope is skipped and reported.
- `check-english.mjs [--inventory] [--max <n>] [--quiet]` lists Portuguese left in file names, identifiers and comments.
  The word list is `portuguese-words.txt`.

Dictionary format:

```json
{
  "symbols": { "montar": "build" },
  "properties": { "cenas": "scenes" },
  "files": { "apps/editor/src/video/montar.ts": "build.ts" }
}
```

Always run `pnpm typecheck && pnpm test` after a rename and look at `git diff --stat` before committing.
