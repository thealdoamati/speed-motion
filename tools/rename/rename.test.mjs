import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadProject } from './project.mjs';
import { renameSymbols, moveFiles } from './rename.mjs';
import { looksPortugueseComment, words } from './check-english.mjs';

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'rename-'));
  // the project resolves `ts-morph`'s lib files from here, so only plain TypeScript goes in the fixture
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, skipLibCheck: true }, include: ['src'] }));
  mkdirSync(join(dir, 'src'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, 'src', ...name.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, 'src', name), text);
  }
  return dir;
}

test('renames a function and every import of it', async () => {
  const dir = fixture({
    'montar.ts': 'export function montar(cena: string) { return cena + "!"; }\n',
    'uso.ts': 'import { montar } from "./montar";\nexport const r = montar("a");\n',
  });
  const { project, ours } = loadProject(join(dir, 'tsconfig.json'), dir);
  const report = renameSymbols(project, ours, { montar: 'build', cena: 'scene' }, { properties: false });
  await project.save();
  assert.ok(report.renamed.includes('montar -> build'));
  assert.match(readFileSync(join(dir, 'src/montar.ts'), 'utf8'), /function build\(scene: string\)/);
  assert.match(readFileSync(join(dir, 'src/uso.ts'), 'utf8'), /import \{ build \} from "\.\/montar"/);
});

test('a shorthand property keeps its key, so a data key never changes by accident', async () => {
  const dir = fixture({ 'a.ts': 'const cenas = [1];\nexport const plano = { cenas };\n' });
  const { project, ours } = loadProject(join(dir, 'tsconfig.json'), dir);
  renameSymbols(project, ours, { cenas: 'scenes' }, { properties: false });
  await project.save();
  assert.match(readFileSync(join(dir, 'src/a.ts'), 'utf8'), /const scenes = \[1\]/);
  assert.match(readFileSync(join(dir, 'src/a.ts'), 'utf8'), /\{ cenas: scenes \}/);
});

test('object keys are renamed only in properties mode', async () => {
  const dir = fixture({ 'a.ts': 'export const plano = { cenas: [1] };\nexport const n = plano.cenas.length;\n' });
  const { project, ours } = loadProject(join(dir, 'tsconfig.json'), dir);
  renameSymbols(project, ours, { cenas: 'scenes' }, { properties: false });
  assert.match(project.getSourceFile(join(dir, 'src/a.ts').replace(/\\/g, '/')).getFullText(), /cenas: \[1\]/);
  renameSymbols(project, ours, { cenas: 'scenes' }, { properties: true });
  const text = project.getSourceFile(join(dir, 'src/a.ts').replace(/\\/g, '/')).getFullText();
  assert.match(text, /scenes: \[1\]/);
  assert.match(text, /plano\.scenes\.length/);
});

test('a rename that would clash is skipped and reported', async () => {
  const dir = fixture({ 'a.ts': 'export function f(cena: number) { const scene = 1; return cena + scene; }\n' });
  const { project, ours } = loadProject(join(dir, 'tsconfig.json'), dir);
  const report = renameSymbols(project, ours, { cena: 'scene' }, { properties: false });
  assert.equal(report.renamed.length, 0);
  assert.equal(report.skipped.length, 1);
});

test('moves a file and fixes the import', async () => {
  const dir = fixture({ 'montar.ts': 'export const x = 1;\n', 'uso.ts': 'import { x } from "./montar";\nexport const y = x;\n' });
  const { project } = loadProject(join(dir, 'tsconfig.json'), dir);
  moveFiles(project, { [join(dir, 'src/montar.ts').replace(/\\/g, '/')]: 'build.ts' });
  await project.save();
  assert.ok(existsSync(join(dir, 'src/build.ts')));
  assert.match(readFileSync(join(dir, 'src/uso.ts'), 'utf8'), /from "\.\/build"/);
});

test('the checker splits names into words and tells Portuguese comments from English', () => {
  assert.deepEqual(words('montarCartaoDoPlano'), ['montar', 'cartao', 'do', 'plano']);
  assert.deepEqual(words('SET_FPS'), ['set', 'fps']);
  assert.equal(looksPortugueseComment('// o cartão cabe na tela'), true);
  assert.equal(looksPortugueseComment('// Builds the card that fits the frame'), false);
});
