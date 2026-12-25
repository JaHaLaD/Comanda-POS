// Abre Edge con las mismas opciones que Comanda.exe y manda a imprimir sin que nadie toque nada.
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'

const [edge, perfil, papel] = process.argv.slice(2)
const p = spawn(edge, ['--enable-logging=stderr', '--app=http://localhost:7080/', `--user-data-dir=${perfil}`, '--kiosk-printing', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9333'])
p.stderr.on('data', (d) => { const x = String(d).split('\n').filter((l) => /print/i.test(l)); if (x.length) console.error(x.join('\n').slice(0, 600)) })
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
let salida = 1
try {
  let pagina
  for (let i = 0; i < 40 && !pagina; i++) {
    await espera(500)
    pagina = await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).then((l) => l.find((x) => x.type === 'page' && x.url.includes('localhost:7080'))).catch(() => undefined)
  }
  if (!pagina) throw new Error('Edge no abrió Comanda')
  const ws = new WebSocket(pagina.webSocketDebuggerUrl)
  await new Promise((r) => { ws.onopen = r })
  const pedir = (id, expression) => new Promise((r) => { ws.addEventListener('message', (e) => { const x = JSON.parse(e.data); if (x.id === id) r(x.result.result.value) }); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression } })) })
  let texto = ''
  for (let i = 0; i < 40 && !/Comanda/.test(texto); i++) { await espera(500); texto = await pedir(100 + i, 'document.body?.innerText ?? ""') }
  if (!/Comanda/.test(texto)) throw new Error(`La app no se ve: ${await pedir(3, 'location.href + document.readyState + document.documentElement.outerHTML.slice(0, 1500)')}`)
  console.log('ok · Edge abre Comanda')
  void pedir(2, 'window.print()')
  for (let i = 0; i < 40 && !(existsSync(papel) && statSync(papel).size > 1000); i++) await espera(500)
  if (!existsSync(papel)) {
    console.error((await fetch('http://127.0.0.1:9333/json').then((r) => r.json())).map((x) => `${x.type} ${x.url}`).join('\n'))
    throw new Error('No salió nada por la impresora')
  }
  console.log(`ok · imprime solo, sin ventana de confirmación (${statSync(papel).size} bytes)`)
  salida = 0
} catch (e) { console.error('FALLA ·', e.message) }
p.kill()
process.exit(salida)
