# Contributing

## Setup
Follow the quick start in the [README](README.md). The folder map and "where to change what" are in [CLAUDE.md](CLAUDE.md).

## Rules
- Write code, comments, docs and commit messages in English.
- Keep a pull request to one change.
- The project JSON (`ProjectDataSchema`) is the source of truth.
- Colors and sizes come from `apps/editor/src/styles/tokens.css`.
- Never commit keys, tokens or `.env` files.

## Before opening a pull request
```bash
pnpm typecheck
pnpm test
pnpm test:e2e
```
CI runs the same checks and scans for secrets. Add a test for every fix and feature.

## Commits
[Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`.
