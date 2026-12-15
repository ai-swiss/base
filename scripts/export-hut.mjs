#!/usr/bin/env node
// Exports the mountain-hut example into standalone offline Studio HTML pages, one per shipped language (X109):
// EN and FR today, and automatically DE and IT once shippedLanguages() includes them.
//
//   node scripts/export-hut.mjs --out <dir> [--langs en,fr]

import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/core/config.mjs';
import { shippedLanguages } from '../src/core/messages.mjs';
import { exportStudioPage } from '../src/server/export.mjs';
import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HUT_DIR = join(ROOT, 'examples', 'mountain-hut');

/**
 * Export examples/mountain-hut for every requested language into `outDir`.
 * @param {{ outDir: string, langs?: string[] }} options
 * @returns {Promise<{ lang: string, file: string, texts: number }[]>}
 */
async function exportHutPages({ outDir, langs }) {
  const chosen = (langs ?? shippedLanguages()).filter((l) => typeof l === 'string');
  mkdirSync(outDir, { recursive: true });
  /** @type {{ lang: string, file: string, texts: number }[]} */
  const written = [];
  for (const lang of chosen) {
    const { config, catalog } = loadConfig({ configPath: null, langFlag: lang, standDir: HUT_DIR, rootDir: HUT_DIR });
    const file = join(outDir, `mountain-hut-${lang}.html`);
    const texts = await exportStudioPage(file, {
      rootDir: HUT_DIR,
      folders: null,
      config,
      catalog,
      packageDir: ROOT,
      exportLang: lang,
    });
    written.push({ lang, file, texts });
  }
  return written;
}

/** @param {string[]} argv */
async function main(argv) {
  let outDir = join(ROOT, 'dist', 'hut');
  /** @type {string[] | undefined} */
  let langs;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) outDir = resolve(argv[++i]);
    else if (argv[i] === '--langs' && argv[i + 1]) langs = argv[++i].split(',').filter(Boolean);
    else {
      console.error('usage: node scripts/export-hut.mjs --out <dir> [--langs en,fr]');
      return 2;
    }
  }
  const shipped = shippedLanguages().filter((l) => typeof l === 'string');
  if (langs) {
    const bad = langs.filter((l) => !shipped.includes(l));
    if (bad.length > 0) {
      console.error(`unknown language: ${bad.join(', ')} (shipped: ${shipped.join(', ')})`);
      return 2;
    }
  }
  const results = await exportHutPages({ outDir, langs });
  for (const r of results) console.log(`exported ${r.lang}: ${r.file} (${r.texts} texts)`);
  return 0;
}

if (isStartedScript(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
