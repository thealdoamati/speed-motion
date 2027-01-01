import { Project } from 'ts-morph';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** One TypeScript project over every package, so a rename follows imports across `apps/` and `packages/`. */
export function loadProject(tsConfigFilePath = resolve(root, 'tools/rename/tsconfig.json'), base = root) {
  const project = new Project({ tsConfigFilePath, skipAddingFilesFromTsConfig: false });
  // the workspace packages resolve to their `src` through node_modules symlinks; only files inside the repo are ours
  const isOurs = (sf) => !sf.getFilePath().includes('/node_modules/') && sf.getFilePath().startsWith(base.replace(/\\/g, '/'));
  return { project, ours: () => project.getSourceFiles().filter(isOurs), isOurs };
}

export const rel = (path) => path.replace(root.replace(/\\/g, '/') + '/', '');
