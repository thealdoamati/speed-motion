#!/usr/bin/env node
/**
 * Finds Portuguese left in the code: file and folder names, identifiers and comments.
 * (String literals and JSX text are not checked: they hold test data and pass-through content.)
 *
 *   node tools/rename/check-english.mjs              report; exit 1 if anything is found
 *   node tools/rename/check-english.mjs --inventory  every identifier word with its count, to build the word list
 *   node tools/rename/check-english.mjs --max <n>    fail only above n findings (a ratchet while the migration runs)
 *
 * Identifier words are matched against `portuguese-words.txt` (one word per line) and against accented letters.
 * Comments are flagged when they contain accented letters or at least two common Portuguese function words.
 */
import { SyntaxKind } from 'ts-morph';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject, rel } from './project.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ACCENT = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/;
const STOP = new Set('de da das dos que não para com uma um os em por se mas como quando cada só são está tem já também até onde isso esse essa seu sua ele ela sem mais ou então depois antes entre sobre quem qual quais muito pouco sempre nunca cabe vai vão fica ficam tudo todo toda todos todas'.split(' '));

export const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[^A-Za-z0-9À-ÿ]+/).filter(Boolean).map((w) => w.toLowerCase());

export function portugueseWords() {
  const file = resolve(here, 'portuguese-words.txt');
  return new Set(existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#')) : []);
}

export const looksPortugueseComment = (text) => ACCENT.test(text) || text.toLowerCase().split(/[^a-zà-ÿ]+/).filter((w) => STOP.has(w)).length >= 2;

export function findings({ inventory = false } = {}) {
  const { ours } = loadProject();
  const vocabulary = portugueseWords();
  const found = [];
  const counts = new Map();
  const seenPaths = new Set();
  for (const sf of ours()) {
    const path = rel(sf.getFilePath());
    for (const part of path.split('/')) {
      if (seenPaths.has(part)) continue;
      seenPaths.add(part);
      for (const w of words(part.replace(/\.[a-z]+$/, ''))) if (vocabulary.has(w) || ACCENT.test(w)) found.push({ where: path, kind: 'file name', text: part });
    }
    const seen = new Set();
    for (const id of sf.getDescendantsOfKind(SyntaxKind.Identifier)) {
      const text = id.getText();
      if (seen.has(text)) continue;
      seen.add(text);
      for (const w of words(text)) {
        if (inventory) counts.set(w, (counts.get(w) ?? 0) + 1);
        if (vocabulary.has(w) || ACCENT.test(w)) {
          found.push({ where: `${path}:${id.getStartLineNumber()}`, kind: 'identifier', text });
          break;
        }
      }
    }
    const comments = new Set();
    for (const node of sf.getDescendants()) {
      for (const c of [...node.getLeadingCommentRanges(), ...node.getTrailingCommentRanges()]) {
        const key = c.getPos();
        if (comments.has(key)) continue;
        comments.add(key);
        if (looksPortugueseComment(c.getText())) found.push({ where: `${path}:${sf.getLineAndColumnAtPos(key).line}`, kind: 'comment', text: c.getText().replace(/\s+/g, ' ').slice(0, 90) });
      }
    }
  }
  return { found, counts };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const { found, counts } = findings({ inventory: args.includes('--inventory') });
  if (args.includes('--inventory')) {
    for (const [w, n] of [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) console.log(`${n}\t${w}`);
    process.exit(0);
  }
  const max = args.includes('--max') ? Number(args[args.indexOf('--max') + 1]) : 0;
  const byKind = {};
  for (const f of found) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
  if (!args.includes('--quiet')) for (const f of found.slice(0, 200)) console.log(`${f.kind.padEnd(10)} ${f.where}  ${f.text}`);
  console.log(`${found.length} findings`, byKind);
  process.exit(found.length > max ? 1 : 0);
}
