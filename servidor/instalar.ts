/** Página que ve un equipo nuevo antes de confiar en el servidor. No usa la app ni muestra datos del local. */

const pagina = (cuerpo: string) => `<!doctype html><html lang="es-CL"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Comanda</title><style>
body{margin:0;background:#e8edeb;color:#14201c;font:17px/1.5 system-ui,sans-serif}main{max-width:34rem;margin:0 auto;padding:1.25rem 1rem 3rem}
section{background:#fff;border-radius:1.25rem;padding:1.25rem;margin-top:1rem}h1{font-size:1.5rem;margin:.5rem 0 0}h2{font-size:1.15rem;margin:0 0 .5rem}p{margin:.5rem 0}
ol{margin:.5rem 0;padding-left:1.4rem}li{margin:.5rem 0}a.b{display:block;background:#14201c;color:#fff;text-align:center;text-decoration:none;font-weight:700;padding:1rem;border-radius:1rem;margin:.75rem 0}
summary{font-weight:700;padding:.75rem 0;cursor:pointer}details{border-top:2px solid #d5dcd9}code{font-size:.95rem;overflow-wrap:anywhere}.g{color:#4b5a55;font-size:.95rem}</style></head><body><main>${cuerpo}</main></body></html>`

export const paginaCerrada = () => pagina(`<h1>Comanda</h1><section><h2>Pide que te autoricen</h2>
<p>Un administrador debe tocar <strong>Autorizar otro equipo</strong> en Configuración → Servidor y equipos. Después, vuelve a cargar esta página.</p></section>`)

export const paginaInstalar = (app: string, huella: string) => pagina(`<h1>Conecta este equipo a Comanda</h1>
<section><h2>Paso 1 · Descarga el certificado</h2>
<p>Permite comprobar que hablas con el PC del local y mantiene la conexión cifrada. Se hace una sola vez.</p>
<a class="b" href="/comanda.crt" download>Descargar certificado</a>
<p class="g">Si el navegador advierte sobre el archivo, elige conservarlo.</p></section>
<section><h2>Paso 2 · Instálalo</h2>
<details><summary>Celular o tablet Android</summary><ol>
<li>Abre <strong>Ajustes</strong> y busca <strong>certificado CA</strong>. Suele estar en Seguridad → Más ajustes de seguridad → Cifrado y credenciales → Instalar un certificado.</li>
<li>Elige <strong>Certificado CA</strong> y luego <strong>Instalar de todos modos</strong>.</li>
<li>Escribe el bloqueo de tu pantalla. Si no tienes, Android te pedirá crear uno.</li>
<li>Elige el archivo <strong>comanda.crt</strong> en Descargas.</li></ol>
<p class="g">Android puede avisar que «la red podría estar supervisada». Es un aviso normal: este certificado solo sirve para direcciones de la red del local.</p></details>
<details><summary>iPhone o iPad</summary><ol>
<li>Descárgalo con <strong>Safari</strong> y acepta el perfil.</li>
<li>Abre Ajustes → <strong>Perfil descargado</strong> → Instalar.</li>
<li>Ve a Ajustes → General → Información → <strong>Ajustes de confianza de los certificados</strong> y activa «Comanda del local».</li></ol></details>
<details><summary>Computador con Windows</summary><ol>
<li>Abre el archivo y toca <strong>Instalar certificado</strong> → Usuario actual.</li>
<li>Elige <strong>Colocar todos los certificados en el siguiente almacén</strong> → Examinar → <strong>Entidades de certificación raíz de confianza</strong>.</li>
<li>Termina, acepta el aviso y vuelve a abrir el navegador.</li></ol></details></section>
<section><h2>Paso 3 · Abre Comanda</h2>
<p>Usa Chrome (en iPhone, Safari). Vuelve a escanear el segundo código QR o toca aquí:</p>
<a class="b" href="${app}/">Abrir Comanda</a>
<p><strong>Si aparece un aviso de seguridad, no continúes.</strong> El certificado no quedó instalado: repite el paso 2.</p></section>
<section><details><summary>Comprobar que el certificado es el correcto</summary>
<p class="g">En el PC del local, Comanda muestra esta misma huella. En Android se ve en Credenciales de confianza → Usuario.</p><p><code>${huella}</code></p></details></section>`)
