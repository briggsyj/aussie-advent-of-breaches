#!/usr/bin/env node
// Validates every data/breaches/*.json without building. Exit 1 on the first problem.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSite, loadDays } from './lib/data.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const days = loadDays(join(root, 'data', 'breaches'), loadSite(root));
console.log(`OK: ${Object.keys(days).length} day file(s) valid.`);
