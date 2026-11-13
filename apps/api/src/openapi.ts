/** Genera docs/api/openapi.json sin abrir puerto (CI compara el diff). */
process.env['KANIMASAVE_NO_LISTEN'] = 'true';
process.env['DISABLE_SCHEDULER'] = 'true';
const out = process.argv[2] ?? '../../docs/api/openapi.json';
process.env['WRITE_OPENAPI'] = out;
const { createApp } = await import('./main.js');
const app = await createApp();
await app.close();
console.log(`OpenAPI escrito en ${out}`);
