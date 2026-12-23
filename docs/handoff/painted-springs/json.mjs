/**
 * Reads and writes the JSON of Painted Springs the way its files are laid out: objects on lines of
 * their own, short lists of plain values on one. Used by slots.mjs and place.mjs beside it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const WORLD = resolve(ROOT, 'content', 'stages', 'painted-springs');

const plain = (v) => v === null || typeof v !== 'object';

export function print(v, pad = '') {
  if (plain(v)) return JSON.stringify(v);
  const inner = `${pad}  `;
  if (Array.isArray(v)) {
    if (v.length === 0) return '[]';
    const flat = `[${v.map((x) => print(x, '')).join(', ')}]`;
    if (v.every((x) => plain(x) || (Array.isArray(x) && x.every(plain))) && flat.length < 150) return flat;
    return `[\n${v.map((x) => inner + print(x, inner)).join(',\n')}\n${pad}]`;
  }
  const keys = Object.keys(v);
  if (keys.length === 0) return '{}';
  const flat = `{ ${keys.map((k) => `${JSON.stringify(k)}: ${print(v[k], '')}`).join(', ')} }`;
  if (keys.every((k) => plain(v[k]) || (Array.isArray(v[k]) && v[k].every(plain))) && flat.length < 110) return flat;
  return `{\n${keys.map((k) => `${inner}${JSON.stringify(k)}: ${print(v[k], inner)}`).join(',\n')}\n${pad}}`;
}

/** A file of the world, or any file by its absolute path. */
const at = (name) => (isAbsolute(name) ? name : resolve(WORLD, name));
export const load = (name) => JSON.parse(readFileSync(at(name), 'utf8'));
export function save(name, v) {
  writeFileSync(at(name), `${print(v)}\n`);
  return at(name);
}
