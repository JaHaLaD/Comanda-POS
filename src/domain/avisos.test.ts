import { expect, it } from 'vitest'
import { datosDePrueba } from '../store/seed'
import { ATIENDE, avisosPara, conRegla, reglaDe, visto, type DatosAvisos } from './avisos'
import type { Comanda, Cuenta } from './types'

const AHORA = new Date('2026-05-08T21:30:00')
const hace = (min: number) => new Date(AHORA.getTime() - min * 60_000).toISOString()
const GARZON = { id: '#04', perfilId: 'garzon' }
const OTRO = { id: '#05', perfilId: 'garzon' }
const JEFE = { id: '#02', perfilId: 'encargado' }

function escena(): DatosAvisos & { cuenta: Cuenta; comanda: Comanda } {
  const d = datosDePrueba()
  const mesa = d.mesas[0]
  const cuenta: Cuenta = { id: 'c1', folio: 1, canal: 'mesa', mesaId: mesa.id, garzonId: '#04', estado: 'abierta', comensales: [], lineas: [], pagos: [], padrinos: {}, subgrupos: [], abiertaEn: hace(1) }
  const comanda: Comanda = {
    id: 'k1', numero: 1, cuentaId: 'c1', canal: 'mesa', destino: mesa.nombre, garzonId: '#04', creadaEn: hace(8), notas: {},
    items: [{ id: 'i1', lineaId: 'l1', estacionId: d.estaciones[0].id, nombre: 'Lomo', cantidad: 2, mods: [], comensal: '', estado: 'listo', listoEn: hace(1) }],
  }
  return { config: { ...d.config, avisos: undefined, minutosAlerta: 20 }, estaciones: d.estaciones, mesas: d.mesas, cuentas: [cuenta], comandas: [comanda], cuenta, comanda }
}
const tipos = (d: DatosAvisos, u: Parameters<typeof avisosPara>[1]) => avisosPara(d, u, AHORA).map((a) => a.tipo)

it('un plato listo le llega solo a quien atiende la mesa', () => {
  const d = escena()
  expect(avisosPara(d, GARZON, AHORA)).toMatchObject([{ tipo: 'listo', titulo: `${d.mesas[0].nombre}: listo para servir`, ruta: 'cuenta/c1' }])
  expect(tipos(d, OTRO)).toEqual([])
  expect(tipos(d, JEFE)).toEqual([])
})
it('si nadie lo retira insiste al garzón a los 3 minutos y avisa al encargado a los 6', () => {
  const d = escena()
  d.comanda.items[0].listoEn = hace(3)
  expect(tipos(d, GARZON)).toEqual(['sin_retirar'])
  expect(tipos(d, JEFE)).toEqual([])
  d.comanda.items[0].listoEn = hace(6)
  expect(tipos(d, JEFE)).toEqual(['sin_retirar_jefe'])
  d.comanda.items[0].estado = 'entregado'
  expect([...tipos(d, GARZON), ...tipos(d, JEFE)]).toEqual([])
})
it('«Ya voy» calla lo de ese momento, y otro plato listo vuelve a avisar', () => {
  const d = escena()
  const [a] = avisosPara(d, GARZON, AHORA)
  const vistos = { [a.clave]: a.desde }
  const antes = avisosPara(d, GARZON, new Date(AHORA.getTime() + 5 * 60_000))[0]
  expect(antes.tipo).toBe('sin_retirar')
  expect(visto(vistos, antes.clave, antes.desde)).toBe(true)
  d.comanda.items.push({ ...d.comanda.items[0], id: 'i2', listoEn: hace(0) })
  const luego = avisosPara(d, GARZON, AHORA)[0]
  expect(visto(vistos, luego.clave, luego.desde)).toBe(false)
})
it('mesas sin pedir, con los minutos que elija el local', () => {
  const d = escena()
  d.comandas = []
  d.cuenta.abiertaEn = hace(10)
  expect(tipos(d, GARZON)).toEqual(['sin_pedido'])
  d.cuenta.ultimoPedidoEn = hace(19)
  expect(tipos(d, GARZON)).toEqual([])
  d.cuenta.ultimoPedidoEn = hace(20)
  expect(tipos(d, GARZON)).toEqual(['sin_pedir'])
  Object.assign(d.config, conRegla(d.config, 'sin_pedir', { minutos: 30 }))
  expect(d.config.minutosAlerta).toBe(30)
  expect(reglaDe(d.config, 'sin_pedir').minutos).toBe(30)
  expect(tipos(d, GARZON)).toEqual([])
})
it('quien pidió la cuenta y espera avisa al garzón y a caja, no como mesa sin pedir', () => {
  const d = escena()
  d.comandas = []
  Object.assign(d.cuenta, { estado: 'pidiendo_cuenta', ultimoPedidoEn: hace(60), cuentaPedidaEn: hace(5) })
  expect(tipos(d, GARZON)).toEqual(['cuenta'])
  expect(tipos(d, { id: '#03', perfilId: 'cajero' })).toEqual(['cuenta'])
})
it('cocina oye la comanda nueva y el encargado la atrasada; lo de otro turno no molesta', () => {
  const d = escena()
  const cocina = { id: '#06', perfilId: 'produccion' }
  Object.assign(d.comanda.items[0], { estado: 'pendiente', listoEn: undefined })
  d.comanda.creadaEn = hace(0)
  expect(tipos(d, cocina)).toEqual(['comanda'])
  d.comanda.creadaEn = hace(5)
  expect(tipos(d, cocina)).toEqual([])
  d.comanda.creadaEn = hace(60)
  expect(tipos(d, JEFE)).toEqual(['atrasado'])
  d.comanda.creadaEn = hace(600)
  expect(tipos(d, JEFE)).toEqual([])
})
it('apagar un aviso o cambiar quién lo recibe', () => {
  const d = escena()
  Object.assign(d.config, conRegla(d.config, 'listo', { para: ['encargado'] }))
  expect(tipos(d, GARZON)).toEqual([])
  expect(tipos(d, JEFE)).toEqual(['listo'])
  Object.assign(d.config, conRegla(d.config, 'listo', { para: [ATIENDE], activo: false }))
  expect(tipos(d, GARZON)).toEqual([])
})
it('un delivery listo avisa una vez, sin insistir: espera al repartidor', () => {
  const d = escena()
  Object.assign(d.cuenta, { canal: 'delivery', mesaId: undefined })
  Object.assign(d.comanda, { canal: 'delivery', destino: 'Camila' })
  d.comanda.items[0].listoEn = hace(30)
  expect(tipos(d, GARZON)).toEqual(['listo'])
  expect(tipos(d, JEFE)).toEqual([])
})
