/** Loads the `.env` from the project root. Import before anything that reads `process.env`. */
import { fileURLToPath } from 'node:url';

try {
  // tests never read .env: no real key and no owner database
  if (!process.env.VITEST) process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
} catch {
  // no .env: terminal variables and code defaults apply
}
