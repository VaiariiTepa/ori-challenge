import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/* Exécute le corps réel d'un module avec ses dépendances explicitement
   injectées. Les tests restent des tests de handlers/calcul, pas des E2E. */
export function moduleContext(path, dependencies, exposed, { before = null } = {}) {
  let source = readFileSync(path, 'utf8')
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*\n/gm, '')
    .replace(/^export\s*\{[\s\S]*?\};?\s*$/m, '');
  if (before) source = source.slice(0, source.indexOf(before));
  const context = { console, Intl, URLSearchParams, ...dependencies };
  source += `\nglobalThis.testAPI = { ${exposed.join(', ')} };`;
  vm.runInNewContext(source, context, { filename: String(path) });
  return context.testAPI;
}
