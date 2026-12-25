import { ArrowLeft, BadgePercent, CircleCheck, HeartHandshake, Printer, TicketCheck, UserRoundCheck, Users } from 'lucide-react'
import { useState } from 'react'
import {
  activos, borradores, cobrables, consumoPorComensal, desglose, destinoDe, envioDe, pagado, parteSiguiente, saldoCuenta, totalCuenta, totalLinea, unidadesDePago, type UnidadPago,
} from '../../domain/cuenta'
import { grupoDe, nombreGrupo } from '../../domain/mesas'
import { ticketsDe } from '../../domain/ticket'
import type { Cuenta } from '../../domain/types'
import { clp, hora, plural } from '../../lib/formato'
import { nombreUsuario, usePuede, useStore } from '../../store'
import { cajaAbierta } from '../../store/base'
import { resultado } from '../../ui/avisos'
import { ir, useRuta } from '../../ui/hooks'
import { Boton, BotonIcono, CampoNumero, Contador, Panel, Segmentos } from '../../ui/kit'
import { Comandas } from '../produccion/Comandas'
import { imprimeAlEnviar } from '../produccion/impresion'
import { Punto } from '../../ui/Tonos'
import { Comprobante } from './Comprobante'
import { ConsumoPersonal, DescuentoModal } from './Ajustes'
import { NOMBRE_METODO } from '../../domain/cierre'
import { Pagar, type Cargo } from './Pagar'

type Modo = 'junto' | 'personas' | 'iguales' | 'monto'

export function Cobro({ cuenta }: { cuenta: Cuenta }) {
  const s = useStore()
  const puede = usePuede()
  const vista = useRuta()[2]
  const porPersona = vista === 'personas'
  const [modo, setModo] = useState<Modo>(porPersona ? 'personas' : 'junto')
  const [marcados, setMarcados] = useState<string[]>([])
  const [partes, setPartes] = useState(cuenta.partes?.total ?? Math.max(2, activos(cuenta).length))
  const [abono, setAbono] = useState(0)
  const [comandas, setComandas] = useState<{ auto: boolean } | null>(null)
  const [papel, setPapel] = useState<{ pagoId?: string; reciente?: boolean } | null>(null)
  const [ajuste, setAjuste] = useState<'descuento' | 'personal' | null>(null)

  const mesa = s.mesas.find((m) => m.id === cuenta.mesaId)
  const titulo = destinoDe(cuenta, mesa && nombreGrupo(grupoDe(mesa, s.mesas)))
  const cobra = puede('cobrar')
  const total = totalCuenta(cuenta)
  const saldo = saldoCuenta(cuenta)
  const yaPagado = pagado(cuenta)
  const consumo = consumoPorComensal(cuenta)
  const unidadesPago = unidadesDePago(cuenta)
  const sinEnviar = cuenta.canal !== 'mostrador' && borradores(cuenta).length > 0
  const cerrada = cuenta.estado === 'cerrada' || cuenta.estado === 'anulada'
  const bloqueado = !cobra || sinEnviar || !cajaAbierta(s)
  // Desde la venta rápida se llega directo al medio de pago.
  const [cargo, setCargo] = useState<Cargo | null>(() => (vista === 'pagar' && !bloqueado && !cerrada && saldo > 0 ? { titulo, monto: saldo } : null))
  const tickets = s.comandas.filter((k) => k.cuentaId === cuenta.id).flatMap((k) => ticketsDe(k, s.estaciones, s.usuarios))
  const base = { mesa: 'mesas', mostrador: 'venta', delivery: 'pedidos', retiro: 'pedidos', habitacion: 'pedidos', app: 'pedidos' }[cuenta.canal]
  const divide = cuenta.canal === 'mesa' && cuenta.comensales.length > 1
  const ahorro = cobrables(cuenta).reduce((a, l) => a + desglose(l).bruto - totalLinea(l), 0)
  const cobrar = (c: Cargo) => setCargo(c)
  const alternar = (id: string) => setMarcados((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))

  /** Un pedido pagado antes de entregarse sigue en el tablero hasta que se entregue. */
  const espera = (cuenta.canal === 'delivery' || cuenta.canal === 'retiro') && !cuenta.reparto?.entregadoEn && cuenta.lineas.length > 0
  const finalizar = () => {
    if (espera) return ir(base)
    if (resultado(s.cerrarCuenta(cuenta.id), cuenta.canal === 'mesa' ? `${titulo} quedó libre` : 'Pedido cerrado')) ir(base)
  }

  return (
    <div className="min-h-[calc(100dvh-var(--aviso))]">
      <header className="sticky top-(--aviso) z-10 flex items-center gap-2 border-b border-linea bg-panel p-2 sm:px-4">
        <BotonIcono titulo="Volver" onClick={() => ir(cerrada ? base : `cuenta/${cuenta.id}`)}><ArrowLeft /></BotonIcono>
        <h1 className="min-w-0 flex-1 truncate text-xl">{titulo}</h1>
        <Boton variante="borde" tam="sm" onClick={() => setPapel({})}><Printer size={18} /> {cerrada ? 'Detalle' : 'Pre-cuenta'}</Boton>
      </header>

      <div className="mx-auto grid max-w-6xl gap-4 p-3 sm:p-5 lg:grid-cols-[1fr_24rem] lg:items-start">
        <aside className="space-y-4 lg:sticky lg:top-20 lg:order-2">
          <Panel>
            <dl className="cifra grid grid-cols-[1fr_auto] gap-y-1">
              {ahorro > 0 && <><dt className="text-tinta2">Consumo a precio de carta</dt><dd className="text-right">{clp(total - envioDe(cuenta) + ahorro)}</dd><dt className="text-tinta2">Promociones y descuentos</dt><dd className="text-right">−{clp(ahorro)}</dd></>}
              {envioDe(cuenta) > 0 && <><dt className="text-tinta2">Envío, incluido en el total</dt><dd className="text-right">{clp(envioDe(cuenta))}</dd></>}
              <dt>Total</dt><dd className="text-right font-bold">{clp(total)}</dd>
              {yaPagado > 0 && <><dt>Pagado</dt><dd className="text-right font-bold">−{clp(yaPagado)}</dd></>}
              <dt className="mt-2 text-lg font-bold">Por pagar</dt><dd className="mt-1 text-right text-3xl font-extrabold">{clp(saldo)}</dd>
            </dl>
            {cuenta.consumoPersonalDe && <p className="mt-3 rounded-xl bg-suave p-3 font-semibold">Consumo de personal: {nombreUsuario(s, cuenta.consumoPersonalDe)}. Queda en $0 para caja.</p>}
            {!cerrada && sinEnviar && <p className="mt-3 rounded-xl bg-peligro-suave p-3 font-semibold text-peligro">Hay {plural(borradores(cuenta).length, 'producto', 'productos')} sin enviar a cocina. Envíalos o quítalos antes de cobrar.</p>}
            {!cerrada && !cobra && <p className="mt-3 rounded-xl bg-suave p-3">Aquí puedes organizar quién paga qué. El cobro lo hace la caja.</p>}
            {!cerrada && cobra && !cajaAbierta(s) && <p className="mt-3 rounded-xl bg-peligro-suave p-3 font-semibold text-peligro">La caja está cerrada. Ábrela en el módulo Caja para cobrar.</p>}
            {!cerrada && saldo > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Boton variante="borde" className="shrink text-sm leading-tight" disabled={sinEnviar} onClick={() => setAjuste('descuento')}><BadgePercent size={20} className="shrink-0" /> Descuento o cortesía</Boton>
                <Boton variante="borde" className="shrink text-sm leading-tight" disabled={sinEnviar || yaPagado > 0} onClick={() => setAjuste('personal')}><UserRoundCheck size={20} className="shrink-0" /> Consumo de personal</Boton>
              </div>
            )}
          </Panel>
          {cuenta.pagos.length > 0 && (
            <Panel titulo="Pagos recibidos">
              <ul className="divide-y divide-linea">
                {cuenta.pagos.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 py-2">
                    <span className="min-w-0 flex-1"><strong>{p.etiqueta}</strong><span className="block text-sm text-tinta2">{NOMBRE_METODO[p.metodo]} · {hora(p.fecha)}{p.propina > 0 && ` · propina ${clp(p.propina)}`}</span></span>
                    <span className="cifra font-bold">{clp(p.monto)}</span>
                    <BotonIcono titulo="Imprimir comprobante" onClick={() => setPapel({ pagoId: p.id })}><Printer size={19} /></BotonIcono>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>

        <div className="min-w-0 space-y-4">
          {cerrada ? (
            <Panel className="grid justify-items-center gap-3 py-10 text-center">
              <CircleCheck size={56} className="text-libre-borde" />
              <h2 className="text-2xl">Cuenta cerrada</h2>
              {cuenta.boleta && <p className="max-w-sm text-tinta2">Boleta electrónica en cola. Se emitirá cuando conectes un proveedor del SII en la siguiente fase.</p>}
              {cuenta.canal === 'mostrador' && puede('venta_rapida')
                ? <Boton tam="lg" onClick={() => ir(`cuenta/${s.crearPedido('mostrador')}`)}>Nueva venta</Boton>
                : <Boton tam="lg" onClick={() => ir(base)}>Volver</Boton>}
              {tickets.length > 0 && <Boton variante="borde" onClick={() => setComandas({ auto: false })}><TicketCheck size={20} /> Ver comandas por estación</Boton>}
            </Panel>
          ) : saldo === 0 && !sinEnviar ? (
            <Panel className="grid justify-items-center gap-3 py-10 text-center">
              <CircleCheck size={56} className="text-libre-borde" />
              <h2 className="text-2xl">{total > 0 ? 'Todo pagado' : 'Nada por cobrar'}</h2>
              <Boton tam="lg" onClick={finalizar}>{cuenta.canal === 'mesa' ? 'Cerrar cuenta y liberar mesa' : espera ? 'Volver a Pedidos' : 'Finalizar pedido'}</Boton>
              <Boton variante="borde" onClick={() => ir(`cuenta/${cuenta.id}`)}>Seguir atendiendo</Boton>
            </Panel>
          ) : (
            <>
              {divide && (
                <Segmentos
                  etiqueta="Forma de cobro" className="bg-panel!" valor={modo} onCambio={setModo}
                  opciones={[{ id: 'junto', nombre: 'Todo junto' }, { id: 'personas', nombre: 'Por persona' }, { id: 'iguales', nombre: 'Partes iguales' }, { id: 'monto', nombre: 'Monto parcial' }]}
                />
              )}
              {(modo === 'junto' || !divide) && (
                <Panel titulo={divide ? 'Una persona paga todo' : 'Cobrar'}>
                  <ul className="mb-4 divide-y divide-linea">
                    {cobrables(cuenta).map((l) => <li key={l.id} className="cifra flex justify-between gap-3 py-2"><span>{l.cantidad} × {l.nombre}</span><span className="font-semibold">{clp(totalLinea(l))}</span></li>)}
                  </ul>
                  <Boton tam="lg" className="w-full" disabled={bloqueado} onClick={() => cobrar({ titulo: divide ? 'Cuenta completa' : titulo, monto: saldo })}>Cobrar {clp(saldo)}</Boton>
                </Panel>
              )}
              {modo === 'personas' && divide && (
                <>
                  <Panel titulo="¿Quién consumió qué?" bajada="Elige un padrino si alguien invita. Marca varias personas para que paguen en grupo.">
                    <ul className="divide-y divide-linea">
                      {cuenta.comensales.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                            <input type="checkbox" className="size-6 shrink-0 accent-(--accion)" checked={marcados.includes(c.id)} onChange={() => alternar(c.id)} />
                            <span className="min-w-0"><span className="flex items-center gap-2 font-bold"><Punto cuenta={cuenta} id={c.id} /><span className="truncate">{c.nombre}</span></span><span className="cifra block text-sm text-tinta2">{clp(consumo[c.id] ?? 0)}{c.retirado && ' · se retiró'}</span></span>
                          </label>
                          <label className="flex w-full items-center gap-2 text-sm font-semibold sm:w-auto">
                            <HeartHandshake size={20} className="shrink-0" /> Padrino
                            <select value={cuenta.padrinos[c.id] ?? ''} onChange={(e) => s.asignarPadrino(cuenta.id, c.id, e.target.value || null)} className="min-h-11 flex-1 rounded-xl border-2 border-linea bg-panel px-2 sm:w-44">
                              <option value="">Paga lo suyo</option>
                              {cuenta.comensales.filter((x) => x.id !== c.id && !x.retirado).map((x) => <option key={x.id} value={x.id}>Lo invita {x.nombre}</option>)}
                            </select>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <Boton variante="borde" className="mt-2 w-full" disabled={marcados.length < 2} onClick={() => { s.crearSubgrupo(cuenta.id, marcados); setMarcados([]) }}><Users size={20} /> {marcados.length < 2 ? 'Marca dos o más para agrupar' : `Agrupar a ${marcados.length} personas`}</Boton>
                  </Panel>
                  <Panel titulo="Pagos por hacer">
                    <ul className="space-y-2">{unidadesPago.map((u) => <FilaPago key={u.id} u={u} cuenta={cuenta} bloqueado={bloqueado} onCobrar={cobrar} />)}</ul>
                  </Panel>
                </>
              )}
              {modo === 'iguales' && divide && (
                <Panel titulo="Dividir en partes iguales">
                  <div className="flex justify-center py-2"><Contador grande etiqueta="Número de partes" valor={partes} onMenos={() => setPartes(Math.max(2, partes - 1, (cuenta.partes?.pagadas ?? 0) + 1))} onMas={() => setPartes(partes + 1)} /></div>
                  {(() => {
                    const pagadas = cuenta.partes?.total === partes ? cuenta.partes.pagadas : 0
                    const monto = parteSiguiente(cuenta, partes)
                    return (
                      <>
                        <p className="mb-4 text-center text-tinta2">{pagadas ? `${plural(pagadas, 'parte pagada', 'partes pagadas')}, faltan ${partes - pagadas}` : `${partes} partes de ${clp(monto)} aprox.`}</p>
                        <Boton tam="lg" className="w-full" disabled={bloqueado} onClick={() => cobrar({ titulo: `Parte ${pagadas + 1} de ${partes}`, monto, partes })}>Cobrar parte {pagadas + 1} · {clp(monto)}</Boton>
                      </>
                    )
                  })()}
                </Panel>
              )}
              {modo === 'monto' && divide && (
                <Panel titulo="Cobrar un monto parcial" bajada="Para un abono o cuando alguien quiere poner una cantidad fija. Se descuenta de lo que falta pagar.">
                  <CampoNumero etiqueta="Monto" valor={abono} onValor={setAbono} />
                  <Boton tam="lg" className="mt-4 w-full" disabled={bloqueado || abono <= 0 || abono > saldo} onClick={() => cobrar({ titulo: 'Abono', monto: abono })}>{abono > saldo ? `Lo máximo es ${clp(saldo)}` : `Cobrar ${clp(abono)}`}</Boton>
                </Panel>
              )}
            </>
          )}
        </div>
      </div>

      {cargo && (
        <Pagar sinPropina={cuenta.canal === 'delivery' || cuenta.canal === 'retiro'}
          cargo={cargo} onCerrar={() => setCargo(null)}
          onPagar={(p) => {
            if (!resultado(s.registrarPago(cuenta.id, { ...p, monto: cargo.monto, comensalIds: cargo.comensalIds, partes: cargo.partes, etiqueta: cargo.titulo }), 'Pago registrado')) return
            setCargo(null)
            setAbono(0)
            const c = useStore.getState().cuentas.find((x) => x.id === cuenta.id)!
            setPapel({ pagoId: c.pagos.at(-1)!.id, reciente: true })
            if (cuenta.canal === 'mostrador' && saldoCuenta(c) === 0) s.cerrarCuenta(cuenta.id)
          }}
        />
      )}
      {papel && <Comprobante cuenta={cuenta} titulo={titulo} pagoId={papel.pagoId} onCerrar={() => { setPapel(null); if (papel.reciente && cuenta.canal === 'mostrador' && imprimeAlEnviar()) setComandas({ auto: true }) }} />}
      {comandas && <Comandas tickets={tickets} titulo={titulo} auto={comandas.auto} onCerrar={() => setComandas(null)} />}
      {ajuste === 'descuento' && <DescuentoModal cuenta={cuenta} titulo={titulo} onCerrar={() => setAjuste(null)} />}
      {ajuste === 'personal' && <ConsumoPersonal cuenta={cuenta} titulo={titulo} onCerrar={() => setAjuste(null)} />}
    </div>
  )
}

function FilaPago({ u, cuenta, bloqueado, onCobrar }: { u: UnidadPago; cuenta: Cuenta; bloqueado: boolean; onCobrar: (c: Cargo) => void }) {
  const deshacer = useStore((s) => s.deshacerSubgrupo)
  const nombres = u.comensalIds.map((id) => cuenta.comensales.find((c) => c.id === id)?.nombre)
  const otros = u.subgrupoId ? nombres : nombres.slice(1)
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl bg-suave p-3">
      <span className="min-w-0 flex-1">
        <strong className="block">{u.titulo}</strong>
        {otros.length > 0 && <span className="block text-sm text-tinta2">{u.subgrupoId ? '' : 'Invita a '}{otros.join(', ')}</span>}
        {u.subgrupoId && <button type="button" className="min-h-8 text-sm font-semibold underline" onClick={() => deshacer(cuenta.id, u.subgrupoId!)}>Deshacer grupo</button>}
      </span>
      {u.saldo > 0
        ? <Boton disabled={bloqueado} onClick={() => onCobrar({ titulo: u.titulo, monto: u.saldo, comensalIds: u.comensalIds })}>Cobrar {clp(u.saldo)}</Boton>
        : <span className="flex items-center gap-1.5 font-bold text-libre-tx"><CircleCheck size={20} /> {(u.comensalIds.some((id) => cuenta.pagos.some((p) => p.cubre[id]))) ? 'Pagado' : 'Sin consumo'}</span>}
    </li>
  )
}
