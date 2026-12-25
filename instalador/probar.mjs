// Usa el servidor instalado como lo haría el PC de caja y un celular. `probar.ps1` lo corre en Windows.
import { readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:https'
import { networkInterfaces } from 'node:os'

const PC = 'http://localhost:7080'
const [fase, memoria] = process.argv.slice(2)
const ok = (v, que) => { if (!v) { console.error(`FALLA · ${que}`); process.exit(1) } console.log(`ok · ${que}`) }
const m = fase === 'crear' ? {} : JSON.parse(readFileSync(memoria, 'utf8'))
const pedir = async (f, datos) => {
  const r = await fetch(`${PC}/api/${f}`, datos ? { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: PC, Cookie: m.cookie ?? '' }, body: JSON.stringify(datos) } : { headers: { Cookie: m.cookie ?? '' } })
  const c = r.headers.get('set-cookie')
  if (c) m.cookie = c.split(';')[0]
  return r.json()
}
/** Cada envío dice a qué local pertenece. */
const deEste = async (datos) => ({ p_local: (await pedir('estado')).local, ...datos })
const entrar = async () => (await pedir('iniciar_turno', await deEste({ p_usuario: '#01', p_pin: '739182' }))).token

if (fase === 'crear') {
  ok((await pedir('estado')).primero, 'recién instalado, el propio PC entra sin código')
  await pedir('aprobar', { codigo: '', nombre: 'PC de caja' })
  ok((await pedir('crear_local', {
    p_perfiles: [{ id: 'admin', nombre: 'Administrador', permisos: ['equipo', 'configurar'] }], p_usuarios: [{ id: '#01', nombre: 'Rosa', perfilId: 'admin', activo: true }],
    p_admin: '#01', p_pin: '739182', p_cambios: [{ t: 'config', id: 'config', op: 'alta', v: { nombreLocal: 'La Esquina' } }],
  })).ok, 'crea el local')
  ok(!(await pedir('estado')).primero, 'nadie más entra sin código')
  const token = await entrar()
  ok(token, 'valida el PIN')
  ok((await pedir('estado')).local, 'cada envío sabe a qué local pertenece')
  const { codigo } = await pedir('equipos_codigo', await deEste({ p_token: token }))
  const ip = Object.values(networkInterfaces()).flat().find((x) => x.family === 'IPv4' && !x.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(x.address))?.address
  ok(ip, `tiene dirección de red (${ip})`)
  const crt = Buffer.from(await (await fetch(`http://${ip}:7080/comanda.crt`)).arrayBuffer())
  const ca = `-----BEGIN CERTIFICATE-----\n${crt.toString('base64')}\n-----END CERTIFICATE-----`
  const r = await new Promise((si, no) => {
    const q = request(`https://${ip}:7443/api/aprobar`, { method: 'POST', ca, headers: { 'Content-Type': 'application/json', Origin: `https://${ip}:7443` } }, (x) => { x.resume(); si(x) })
    q.on('error', no)
    q.end(JSON.stringify({ codigo, nombre: 'Celular' }))
  })
  ok(r.headers['set-cookie']?.[0].startsWith('__Host-'), 'un celular se autoriza por la conexión cifrada')
  const e = await pedir('respaldo_ahora', { p_token: token })
  ok(e.ultimo && e.externo && !e.error, `respalda en el PC y en ${e.externas}`)
  const foto = await (await fetch(`${PC}/api/leer_foto`, { method: 'POST', headers: { 'Content-Type': 'image/png', Origin: PC, Cookie: m.cookie, 'X-Token': token }, body: readFileSync(new URL('./factura-prueba.png', import.meta.url)) })).json()
  ok(foto.filas?.some((f) => /PALTA HASS.*3\.500\s+35\.000/.test(f)), `lee la foto de una factura sin internet ${foto.error ?? ''}`)
  writeFileSync(memoria, JSON.stringify(m))
} else {
  const token = await entrar()
  ok(token, `${fase}: el equipo sigue autorizado y el PIN funciona`)
  const s = await pedir('sincronizar', await deEste({ p_movimientos: [], p_cursor: 0, p_token: token }))
  ok(s.filas?.some((f) => f.t === 'config' && f.datos.nombreLocal === 'La Esquina'), `${fase}: los datos siguen ahí`)
}
