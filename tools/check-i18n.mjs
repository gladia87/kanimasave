#!/usr/bin/env node
/**
 * Verificación de traducciones de los frontends (sin dependencias).
 *
 *  1. Paridad castellano/catalán: mismas claves y mismos parámetros `{nombre}` en cada texto.
 *  2. Claves usadas: todo literal `'prefijo.clave'` con un prefijo de catálogo debe existir.
 *  3. Claves huérfanas: toda clave de la app debe usarse (literal o por prefijo dinámico
 *     `'prefijo.' + valor` / `` `prefijo.${valor}` ``).
 *  4. Texto literal en plantillas inline: texto visible o atributos de accesibilidad
 *     (`title`, `placeholder`, `aria-label`, `alt`, `label`) sin pasar por `| t`.
 *
 * Uso: node tools/check-i18n.mjs            (sale con código 1 si hay problemas)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const DOMAIN = {
  es: 'packages/shared/src/i18n/domain.es.ts',
  ca: 'packages/shared/src/i18n/domain.ca.ts',
};
/** `parts`: catálogos adicionales de carga diferida (`<parte>.es.ts` / `<parte>.ca.ts`). */
const APPS = [
  { name: 'admin-web', src: 'apps/admin-web/src/app', catalogDir: 'core/i18n', parts: ['help'] },
  { name: 'field-pwa', src: 'apps/field-pwa/src/app', catalogDir: 'core/i18n', parts: [] },
];
/** Palabras que no se traducen (marca, unidades, siglas idénticas en ambos idiomas). */
const ALLOWED_TEXT = new Set([
  'KanimaSave',
  'by',
  'CMS',
  'Group',
  'min',
  'AP',
  'Vet',
  'PWA',
  'CSV',
  'XLSX',
  'GPS',
  'DEV',
]);

const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** Extrae `'clave': 'texto'` (texto con comillas simples, dobles o en varias líneas). */
function parseCatalog(path) {
  const src = read(path);
  const out = new Map();
  const re = /^\s*'([\w]+\.[^']+)'\s*:\s*\n?\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/gm;
  for (const m of src.matchAll(re)) out.set(m[1], m[2] ?? m[3] ?? '');
  return out;
}

const params = (text) =>
  [...text.matchAll(/\{(\w+)(?:\|[^}]*)?\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',');

function walk(dir) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (f.endsWith('.ts') && !f.endsWith('.spec.ts')) out.push(p);
  }
  return out;
}

const permissions = new Set(
  [...read('packages/shared/src/permissions.ts').matchAll(/:\s*'([a-z]+(?:\.[a-z]+)+)'/g)].map((m) => m[1]),
);

const problems = [];
const report = (where, msg) => problems.push(`${where}: ${msg}`);

function checkParity(label, es, ca) {
  for (const [k, v] of es) {
    if (!ca.has(k)) report(label, `falta en catalán: ${k}`);
    else if (params(v) !== params(ca.get(k)))
      report(label, `parámetros distintos en ${k}: es{${params(v)}} ca{${params(ca.get(k))}}`);
  }
  for (const k of ca.keys()) if (!es.has(k)) report(label, `sobra en catalán: ${k}`);
}

const domainEs = parseCatalog(DOMAIN.es);
checkParity('dominio', domainEs, parseCatalog(DOMAIN.ca));

/** Elimina interpolaciones, bloques de control y comentarios de una plantilla. */
function visibleText(tpl) {
  return tpl
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    .replace(/@(if|for|else if|else|switch|case|default|empty|defer)\b[^{]*\{/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
    .replace(/@let\s[^;]*;/g, ' ')
    .replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, '\n');
}

/** Catálogo de la app en un idioma: el principal más sus partes de carga diferida. */
function appCatalog(app, lang) {
  const out = parseCatalog(`${app.src}/${app.catalogDir}/${lang}.ts`);
  for (const part of app.parts) {
    for (const [k, v] of parseCatalog(`${app.src}/${app.catalogDir}/${part}.${lang}.ts`)) {
      if (out.has(k)) report(app.name, `clave duplicada en ${part}.${lang}.ts: ${k}`);
      out.set(k, v);
    }
  }
  return out;
}

for (const app of APPS) {
  const es = appCatalog(app, 'es');
  const ca = appCatalog(app, 'ca');
  checkParity(app.name, es, ca);
  const known = new Set([...es.keys(), ...domainEs.keys()]);
  const prefixes = new Set([...known].map((k) => k.split('.')[0]));
  const used = new Set();
  const dynamic = new Set();

  for (const file of walk(join(ROOT, app.src))) {
    if (file.includes(app.catalogDir.replace('/', '\\')) || file.includes(app.catalogDir)) {
      if (/[\\/](?:\w+\.)?(es|ca)\.ts$/.test(file)) continue;
    }
    const rel = relative(ROOT, file).replaceAll('\\', '/');
    const src = readFileSync(file, 'utf8');

    for (const m of src.matchAll(/'([a-z][A-Za-z]*)\.([A-Za-z0-9_]+)'/g)) {
      const key = `${m[1]}.${m[2]}`;
      if (!prefixes.has(m[1]) || permissions.has(key) || key.startsWith('kanimasave.')) continue;
      used.add(key);
      if (!known.has(key)) report(rel, `clave inexistente: ${key}`);
    }
    for (const m of src.matchAll(/'([a-z][A-Za-z]*\.)'\s*\+|`([a-z][A-Za-z]*\.)\$\{/g))
      dynamic.add(m[1] ?? m[2]);

    for (const t of src.matchAll(/template:\s*`([\s\S]*?)`,?\s*\n\s*(?:styles|\}\))/g)) {
      const tpl = t[1];
      for (const line of visibleText(tpl).split('\n')) {
        const words = line.trim().match(/[A-Za-zÀ-ÿ]{2,}/g) ?? [];
        const bad = words.filter((w) => !ALLOWED_TEXT.has(w));
        if (bad.length) report(rel, `texto sin traducir en plantilla: «${line.trim()}»`);
      }
      for (const a of tpl.matchAll(/\s(title|placeholder|aria-label|alt|label)="([^"]*)"/g)) {
        if (/[A-Za-zÀ-ÿ]{2,}/.test(a[2]) && !ALLOWED_TEXT.has(a[2]))
          report(rel, `atributo ${a[1]} sin traducir: «${a[2]}»`);
      }
    }
  }

  for (const k of es.keys()) {
    const p = `${k.split('.')[0]}.`;
    if (!used.has(k) && !dynamic.has(p)) report(app.name, `clave sin uso: ${k}`);
  }
}

if (problems.length) {
  console.error(`check-i18n: ${problems.length} problema(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('check-i18n: catálogos es/ca completos y coherentes; sin textos sin traducir.');
