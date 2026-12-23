/* global URL */
/**
 * Lets plain node import the project's own TypeScript (`src/**` with its extensionless imports,
 * `@prismfall/sdk`, the modules of Monarch Grove), so that the butterflies can be measured without
 * a browser. The other scripts of this folder start with it.
 */
import { createRequire, registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const ts = createRequire(new URL('package.json', root))('typescript');
const own = (url) => url.startsWith(root.href) && !url.includes('/node_modules/');

registerHooks({
  resolve(name, context, next) {
    if (name === '@prismfall/sdk') return next(new URL('src/sdk/index.ts', root).href, context);
    const from = context.parentURL ?? '';
    if (own(from) && name.startsWith('.') && !/\.(ts|js|json|mjs)$/.test(name)) {
      const base = new URL(name, from).href;
      for (const end of ['.ts', '.tsx', '/index.ts']) {
        if (existsSync(fileURLToPath(base + end))) return next(base + end, context);
      }
    }
    return next(name, context);
  },
  load(url, context, next) {
    if (!own(url) || !url.endsWith('.ts')) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions: { target: 99, module: 99 } });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});

export const sdk = await import(new URL('src/sdk/index.ts', root).href);
/** One module of the world, by its file name. */
export const world = (file) => import(new URL(`content/stages/monarch-grove/${file}`, root).href);
/** One JSON file of the world. */
export const json = (file) => JSON.parse(readFileSync(new URL(`content/stages/monarch-grove/${file}`, root), 'utf8'));
/** What stage.json gives a layer. */
export const params = (id) => json('stage.json').environment.layers.find((layer) => layer.id === id).params;
