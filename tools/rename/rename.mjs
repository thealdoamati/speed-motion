#!/usr/bin/env node
/**
 * Renames symbols and files from a dictionary, following every import (TypeScript language service via ts-morph).
 *
 *   node tools/rename/rename.mjs <dictionary.json> [--dry] [--properties]
 *
 * dictionary.json:
 *   { "symbols": { "montar": "build" },            // functions, variables, types, parameters, classes, enums
 *     "properties": { "cenas": "scenes" },         // object keys and members: data contract, only with --properties
 *     "files": { "apps/editor/src/video/montar.ts": "build.ts" } }   // new base name (file or folder)
 *
 * A rename that would clash with a name already used in the same scope is skipped and reported, never forced.
 * Object-literal shorthand keeps its key (`{ cenas }` becomes `{ cenas: scenes }`), so a data key never changes by accident.
 */
import { Node, SyntaxKind } from 'ts-morph';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject, rel, root } from './project.mjs';

const PROPERTY_KINDS = new Set([
  SyntaxKind.PropertyAssignment,
  SyntaxKind.ShorthandPropertyAssignment,
  SyntaxKind.PropertySignature,
  SyntaxKind.PropertyDeclaration,
  SyntaxKind.MethodSignature,
  SyntaxKind.MethodDeclaration,
  SyntaxKind.GetAccessor,
  SyntaxKind.SetAccessor,
]);

/** The scope a declaration lives in: where a second use of the new name would clash. */
function scopeOf(declaration) {
  return declaration.getFirstAncestor((n) => Node.isBlock(n) || Node.isFunctionLikeDeclaration(n) || Node.isSourceFile(n) || Node.isClassDeclaration(n) || Node.isInterfaceDeclaration(n) || Node.isTypeLiteral(n) || Node.isObjectLiteralExpression(n)) ?? declaration.getSourceFile();
}

export function renameSymbols(project, ours, table, { properties }) {
  const report = { renamed: [], skipped: [] };
  const wanted = (id) => Object.prototype.hasOwnProperty.call(table, id.getText());
  for (let pass = 0; pass < 50; pass++) {
    let changed = false;
    for (const sf of ours()) {
      const ids = sf.getDescendantsOfKind(SyntaxKind.Identifier).filter(wanted);
      for (const id of ids) {
        if (id.wasForgotten() || !wanted(id)) continue;
        const from = id.getText();
        const to = table[from];
        let definitions;
        try {
          definitions = id.getDefinitionNodes();
        } catch {
          continue;
        }
        const mine = definitions.filter((d) => ours().includes(d.getSourceFile()));
        if (!mine.length || mine.length !== definitions.length) continue; // lib or node_modules: not ours to rename
        const isProperty = mine.some((d) => PROPERTY_KINDS.has(d.getKind()));
        if (isProperty !== properties) continue;
        const clash = mine.some((d) => scopeOf(d).getDescendantsOfKind(SyntaxKind.Identifier).some((o) => o.getText() === to && !mine.includes(o.getParent()) && o !== id));
        if (clash) {
          const line = `${rel(sf.getFilePath())}: ${from} -> ${to} (the name ${to} is already used in the same scope)`;
          if (!report.skipped.includes(line)) report.skipped.push(line);
          continue;
        }
        id.rename(to, { usePrefixAndSuffixText: true });
        report.renamed.push(`${from} -> ${to}`);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return report;
}

export function moveFiles(project, files) {
  const moved = [];
  for (const [from, to] of Object.entries(files)) {
    const path = resolve(root, from);
    const newPath = resolve(dirname(path), to);
    const file = project.getSourceFile(path);
    const dir = file ? undefined : project.getDirectory(path);
    if (file) file.move(newPath);
    else if (dir) dir.move(newPath);
    else {
      moved.push(`MISSING ${from}`);
      continue;
    }
    moved.push(`${from} -> ${basename(newPath)}`);
  }
  return moved;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dictPath, ...flags] = process.argv.slice(2);
  if (!dictPath) {
    console.error('Usage: node tools/rename/rename.mjs <dictionary.json> [--dry] [--properties]');
    process.exit(2);
  }
  const dict = JSON.parse(readFileSync(resolve(dictPath), 'utf8'));
  const { project, ours } = loadProject();
  const table = flags.includes('--properties') ? dict.properties ?? {} : dict.symbols ?? {};
  const report = renameSymbols(project, ours, table, { properties: flags.includes('--properties') });
  const moved = flags.includes('--properties') ? [] : moveFiles(project, dict.files ?? {});
  console.log(`renamed ${report.renamed.length} symbols, moved ${moved.length} files`);
  for (const s of report.skipped) console.log(`skipped: ${s}`);
  for (const m of moved) console.log(`moved: ${m}`);
  if (flags.includes('--dry')) console.log('dry run: nothing written');
  else await project.save();
}
