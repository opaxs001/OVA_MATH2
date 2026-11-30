// Verificación OPCIONAL de los recursos externos (requiere internet). No se ejecuta en el OVA ni en `npm test`.
// Si el entorno no tiene acceso a los proveedores, cada enlace se marca PENDIENTE en lugar de darlo por bueno o por malo.
// Uso: npm run verify:recursos
import { VIDEOS, EXTERNOS, LECTURAS_EXT, VERIFICACION_PENDIENTE, urlVideo } from '../src/contenido/Recursos';

const out: string[] = [];
let pendientes = 0;
const ua = { headers: { 'user-agent': 'Mozilla/5.0 (SinuQuest verificador)' }, signal: AbortSignal.timeout(12000) } as RequestInit;
const nota = (id: string, texto: string) => { out.push(`${id} · ${texto}`); };

for (const v of VIDEOS) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(urlVideo(v.id))}`, ua);
    const j = r.ok ? await r.json() as { title: string; author_name: string } : null;
    nota(`VIDEO ${v.id}`, j ? `oEmbed ${r.status} · título ${j.title === v.titulo ? 'COINCIDE' : `DIFIERE: ${j.title}`} · canal ${j.author_name === v.canal ? 'COINCIDE' : `DIFIERE: ${j.author_name}`}` : `oEmbed ${r.status} · NO DISPONIBLE / NO INCRUSTABLE`);
  } catch (e) { pendientes++; nota(`VIDEO ${v.id}`, `PENDIENTE · sin verificar (${String(e).slice(0, 80)})`); }
}
for (const x of [...EXTERNOS.map((e) => ({ id: e.id, url: e.embed ?? e.url })), ...LECTURAS_EXT.map((l) => ({ id: l.id, url: l.url }))]) {
  try {
    const r = await fetch(x.url, ua);
    const xfo = r.headers.get('x-frame-options'), csp = r.headers.get('content-security-policy')?.match(/frame-ancestors[^;]*/)?.[0];
    nota(x.id, `HTTP ${r.status}${xfo ? ` · X-Frame-Options: ${xfo}` : ''}${csp ? ` · ${csp}` : ''}`);
  } catch (e) { pendientes++; nota(x.id, `PENDIENTE · sin verificar (${String(e).slice(0, 80)})`); }
}
console.log(out.join('\n'));
console.log(`\nRecursos listados: ${VERIFICACION_PENDIENTE.length} · PENDIENTES DE VERIFICACIÓN en esta ejecución: ${pendientes}`);
if (pendientes) console.log('El OVA no depende de estos enlaces: son complementarios y se cargan solo a petición de la persona usuaria.');
