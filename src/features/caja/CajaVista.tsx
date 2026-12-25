import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, Lock, Printer } from 'lucide-react'
import { useState } from 'react'
import { alcanceDe, cobrosTardios, diferenciaDe, esCiego, NOMBRE_CANAL, NOMBRE_METODO, propinasDe, verDiferencia, verJornada } from '../../domain/cierre'
import { destinoDe, saldos, sobrepagada } from '../../domain/cuenta'
import { jornadaDe } from '../../domain/tiempo'
import type { Cuenta, MetodoPago } from '../../domain/types'
import { clp, fechaHora, hora } from '../../lib/formato'
import { nombreUsuario, usePuede, useStore } from '../../store'
import { efectivoEsperado } from '../../store/admin'
import { cajaAbierta } from '../../store/base'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { avisar, confirmar, resultado } from '../../ui/avisos'
import { ir, useAhora } from '../../ui/hooks'
import { Boton, BotonIcono, Campo, CampoNumero, Modal, Pagina, Panel, Vacio } from '../../ui/kit'
import { Comprobante } from '../cobro/Comprobante'
import { ContextoDia, useDia } from './ContextoDia'
import { ReporteCierre } from './Cierre'

const sumaPor = <K extends string>(xs: { k: K; n: number }[]) => {
  const m = new Map<K, number>()
  for (const { k, n } of xs) m.set(k, (m.get(k) ?? 0) + n)
  return [...m].sort((a, b) => b[1] - a[1])
}

export function CajaVista() {
  const s = useStore()
  const jornada = jornadaDe(useAhora(), s.config.horaCorte)
  const caja = cajaAbierta(s)
  const [dialogo, setDialogo] = useState<'abrir' | 'retiro' | 'ingreso' | 'cerrar' | null>(null)
  const puede = usePuede()
  const [reporte, setReporte] = useState<string | null>(null)
  // Mientras la caja está abierta, quien cuenta no debe saber cuánto tendría que haber.
  const ciega = !!caja && esCiego(s)
  const sinTotales = ciega && !puede('auditoria')
  const [papel, setPapel] = useState<{ cuenta: Cuenta; pagoId: string } | null>(null)
  const nombreDe = (c: Cuenta) => destinoDe(c, s.mesas.find((m) => m.id === c.mesaId)?.nombre)

  const pagos = s.cuentas.flatMap((c) => c.pagos.map((p) => ({ p, c }))).filter((x) => x.p.jornada === jornada).sort((a, b) => b.p.fecha.localeCompare(a.p.fecha))
  const ventas = pagos.reduce((a, x) => a + x.p.monto, 0)
  const propinas = pagos.reduce((a, x) => a + x.p.propina, 0)
  const porMetodo = sumaPor(pagos.map((x) => ({ k: x.p.metodo as MetodoPago, n: x.p.monto + x.p.propina + x.p.redondeo })))
  const porCanal = sumaPor(pagos.map((x) => ({ k: x.c.canal, n: x.p.monto })))
  const porGarzon = propinasDe(pagos, s.config.propinas)
  const cola = s.cuentas.filter((c) => c.boleta === 'pendiente_envio').length
  const cajasAbiertas = s.cajas.filter((c) => !c.cerradaEn).length
  const pagadasDeMas = s.cuentas.filter((c) => c.pagos.some((p) => p.jornada === jornada) && sobrepagada(c))
  // Las cerradas antes de que existiera el reporte, o que esperan a que cierre otra caja.
  const conReporte = new Set(s.cierres.flatMap((c) => c.arqueos.map((a) => a.id)))
  const anteriores = s.cajas.filter((c) => c.cerradaEn && !conReporte.has(c.id)).slice(0, 5)
  const enCalle = s.salidas.filter((x) => !x.rendidaEn)
  const cierre = s.cierres.find((c) => c.id === reporte)

  return (
    <Pagina
      titulo="Caja" bajada={caja ? `Abierta ${fechaHora(caja.abiertaEn)} por ${nombreUsuario(s, caja.abiertaPor)}` : 'La caja está cerrada. Ábrela para poder cobrar.'}
      accion={caja ? (
        <div className="flex flex-wrap gap-2">
          <Boton variante="borde" onClick={() => setDialogo('ingreso')}><ArrowDownToLine size={20} /> Ingreso</Boton>
          <Boton variante="borde" onClick={() => setDialogo('retiro')}><ArrowUpFromLine size={20} /> Retiro</Boton>
          <Boton onClick={() => setDialogo('cerrar')}><Lock size={18} /> Cerrar caja</Boton>
        </div>
      ) : <Boton tam="lg" onClick={() => setDialogo('abrir')}>Abrir caja</Boton>}
    >
      {enCalle.length > 0 && (
        <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-panel p-4">
          <span className="min-w-0"><strong>{enCalle.map((x) => x.repartidor).join(', ')}</strong> anda en la calle{enCalle.some((x) => x.cambio) && ` con ${clp(enCalle.reduce((a, x) => a + x.cambio, 0))} para vuelto`}. Debe rendir antes de cerrar la caja.</span>
          <Boton variante="borde" tam="sm" onClick={() => ir('pedidos')}>Ir a Pedidos</Boton>
        </p>
      )}
      {cajasAbiertas > 1 && <p role="status" className="rounded-2xl border-2 border-peligro bg-panel p-4 font-semibold">Hay {cajasAbiertas} cajas abiertas: se abrieron en equipos distintos. Cierra esta y aparecerá la otra.</p>}
      {pagadasDeMas.length > 0 && (
        <Panel titulo="Cobros por revisar" bajada="Se pagó más de lo consumido. Puede ser un cobro repetido desde dos equipos: confirma con el cliente y devuelve la diferencia.">
          <ul className="divide-y divide-linea">
            {pagadasDeMas.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1"><strong className="block break-words">{nombreDe(c)}</strong><span className="text-sm text-tinta2">{c.pagos.map((p) => `${hora(p.fecha)} ${clp(p.monto)}`).join(' · ')}</span></span>
                <span className="cifra font-bold text-peligro">{clp(Object.values(saldos(c)).reduce((a, n) => a - Math.min(0, n), 0))} de más</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Dato nombre="Ventas de la jornada" valor={sinTotales ? OCULTO : clp(ventas)} />
        <Dato nombre="Propinas de la jornada" valor={clp(propinas)} />
        <Dato nombre="Efectivo en el cajón" valor={!caja ? '—' : ciega ? OCULTO : clp(efectivoEsperado(s, caja.id))} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel titulo="Por medio de pago" bajada="Incluye propinas"><Filas filas={porMetodo.map(([k, n]) => [NOMBRE_METODO[k], ciega && k === 'efectivo' ? null : n])} /></Panel>
        <Panel titulo="Por canal"><Filas filas={porCanal.map(([k, n]) => [NOMBRE_CANAL[k], sinTotales ? null : n])} /></Panel>
        <Panel titulo="Propinas" bajada={s.config.propinas === 'comun' ? 'Fondo común, en partes iguales entre quienes atendieron' : 'Individual por garzón'}>
          <Filas filas={porGarzon.map((x) => [nombreUsuario(s, x.usuarioId), x.monto])} />
        </Panel>
      </div>
      <Panel titulo="Pagos de la jornada" bajada={cola ? `${cola} boleta(s) en cola, a la espera de conectar un proveedor SII` : undefined}>
        {pagos.length ? (
          <ul className="divide-y divide-linea">
            {pagos.map(({ p, c }) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <span className="cifra w-12 text-tinta2">{hora(p.fecha)}</span>
                <span className="min-w-0 flex-1"><strong className="block truncate">{nombreDe(c)}</strong><span className="block truncate text-sm text-tinta2">{p.etiqueta} · {NOMBRE_METODO[p.metodo]}{p.habitacion && ` ${p.habitacion}`}{p.propina > 0 && ` · propina ${clp(p.propina)}`}</span></span>
                <span className="cifra font-bold">{clp(p.monto)}</span>
                <BotonIcono titulo="Ver comprobante" onClick={() => setPapel({ cuenta: c, pagoId: p.id })}><Printer size={19} /></BotonIcono>
              </li>
            ))}
          </ul>
        ) : <Vacio>Todavía no hay pagos en esta jornada.</Vacio>}
      </Panel>
      {caja && caja.movimientos.length > 0 && (
        <Panel titulo="Movimientos de efectivo">
          <ul className="divide-y divide-linea">
            {caja.movimientos.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2">
                <span className="cifra w-12 text-tinta2">{hora(m.fecha)}</span>
                <span className="min-w-0 flex-1"><strong>{m.motivo}</strong><span className="block text-sm text-tinta2">{nombreUsuario(s, m.usuarioId)}{m.apruebaId && ` · aprobó ${nombreUsuario(s, m.apruebaId)}`}</span></span>
                <span className="cifra font-bold">{m.tipo === 'retiro' ? '−' : '+'}{clp(m.monto)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {s.cierres.length > 0 && (
        <Panel titulo="Reportes de cierre" bajada="Quedan guardados como se emitieron. Toca uno para verlo o imprimirlo.">
          <ul className="divide-y divide-linea">
            {s.cierres.slice(0, 31).map((c, n) => {
              const dif = diferenciaDe(c)
              const viejo = c.alcance === 'jornada' && s.cierres.slice(0, n).some((x) => x.alcance === 'jornada' && x.jornada === c.jornada)
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => setReporte(c.id)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                    <span className="min-w-0 flex-1">
                      <strong className="block first-letter:uppercase">{verJornada(c.jornada)}</strong>
                      <span className="block text-sm text-tinta2">{c.alcance === 'jornada' ? 'Jornada' : 'Caja'} · {fechaHora(c.fecha)} · {c.responsable}</span>
                      {viejo && <span className="block text-sm font-semibold">Hay uno más reciente de esta jornada</span>}
                      {cobrosTardios(c, s) > 0 && <span className="block text-sm font-semibold text-peligro">Llegaron cobros después del cierre</span>}
                    </span>
                    <span className="cifra shrink-0 text-right"><strong className="block">{clp(c.ventas)}</strong><span className={`text-sm ${dif ? 'font-bold text-peligro' : 'text-tinta2'}`}>{verDiferencia(dif)}</span></span>
                    <ChevronRight className="shrink-0 text-tinta2" size={20} />
                  </button>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}
      {anteriores.length > 0 && (
        <Panel titulo="Cajas cerradas sin reporte" bajada={caja && alcanceDe(s) === 'jornada' ? 'El reporte de la jornada sale al cerrar la última caja.' : undefined}>
          <ul className="divide-y divide-linea">
            {anteriores.map((c) => {
              const dif = (c.contado ?? 0) - (c.esperado ?? 0)
              return (
                <li key={c.id} className="cifra flex flex-wrap justify-between gap-x-4 py-2">
                  <span>{fechaHora(c.cerradaEn!)} · {nombreUsuario(s, c.cerradaPor!)}</span>
                  <span>Contado <strong>{clp(c.contado ?? 0)}</strong> · {dif === 0 ? 'cuadra' : <strong className="text-peligro">{dif > 0 ? 'sobran' : 'faltan'} {clp(Math.abs(dif))}</strong>}</span>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}
      {dialogo && <DialogoCaja tipo={dialogo} onCerrar={() => setDialogo(null)} onReporte={setReporte} />}
      {cierre && <ReporteCierre cierre={cierre} onCerrar={() => setReporte(null)} />}
      {papel && <Comprobante cuenta={papel.cuenta} titulo={nombreDe(papel.cuenta)} pagoId={papel.pagoId} onCerrar={() => setPapel(null)} />}
    </Pagina>
  )
}

const Dato = ({ nombre, valor }: { nombre: string; valor: string }) => (
  <div className="rounded-2xl bg-panel p-4"><p className="text-sm text-tinta2">{nombre}</p><p className="cifra text-3xl font-extrabold">{valor}</p></div>
)
const OCULTO = 'Al cerrar'
const Filas = ({ filas }: { filas: [string, number | null][] }) =>
  filas.length ? <dl className="cifra grid grid-cols-[1fr_auto] gap-y-2">{filas.map(([k, n]) => <div key={k} className="contents"><dt>{k}</dt><dd className="text-right font-bold">{n === null ? OCULTO : clp(n)}</dd></div>)}</dl> : <p className="text-tinta2">Sin movimientos.</p>

const TEXTOS = {
  abrir: ['Abrir caja', 'Efectivo inicial', 'Abrir caja'], retiro: ['Retiro de efectivo', 'Monto a retirar', 'Pedir autorización'],
  ingreso: ['Ingreso de efectivo', 'Monto que ingresa', 'Registrar ingreso'], cerrar: ['Cerrar caja', 'Efectivo contado', 'Cerrar caja'],
} as const

function DialogoCaja({ tipo, onCerrar, onReporte }: { tipo: keyof typeof TEXTOS; onCerrar: () => void; onReporte: (id: string) => void }) {
  const s = useStore()
  const [monto, setMonto] = useState(0)
  const [motivo, setMotivo] = useState('')
  const [titulo, etiqueta, accion] = TEXTOS[tipo]
  const mueve = tipo === 'retiro' || tipo === 'ingreso'
  const caja = cajaAbierta(s)
  const [dia, setDia] = useDia(jornadaDe(new Date(caja?.abiertaEn ?? Date.now()), s.config.horaCorte))
  const seguir = async () => {
    let e: string | undefined
    if (tipo === 'abrir') e = s.abrirCaja(monto)
    else if (tipo === 'cerrar') {
      if (!(await confirmar({ titulo: `¿Contaste ${clp(monto)}?`, detalle: 'Al cerrar se ve la diferencia y el monto ya no se puede corregir.', accion: 'Sí, cerrar caja' }))) return
      e = s.guardarDia(dia) ?? s.cerrarCaja(monto)
    }
    else if (tipo === 'ingreso') e = s.moverEfectivo('ingreso', monto, motivo)
    else {
      if (!monto || !motivo.trim()) return avisar('Indica el monto y el motivo.', 'error')
      const id = await pedirAutorizacion({ permiso: 'aut_retiro', detalle: motivo.trim(), monto })
      if (!id) return
      e = s.moverEfectivo('retiro', monto, motivo, id)
    }
    if (resultado(e, { abrir: 'Caja abierta', cerrar: 'Caja cerrada', ingreso: 'Ingreso registrado', retiro: 'Retiro registrado' }[tipo])) {
      onCerrar()
      const c = tipo === 'cerrar' && useStore.getState().cierres[0]
      if (c && c.arqueos.some((a) => a.id === caja?.id)) onReporte(c.id)
    }
  }
  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-md" bajada={tipo === 'cerrar' && caja ? esCiego(s) ? 'Cuenta todo el efectivo del cajón, con el inicial y las propinas en efectivo. Al cerrar verás si cuadra.' : `Debería haber ${clp(efectivoEsperado(s, caja.id))}. Cuenta todo el efectivo del cajón.` : undefined} pie={<Boton tam="lg" className="w-full" onClick={seguir}>{accion}</Boton>}>
      <div className="space-y-4">
        <CampoNumero etiqueta={etiqueta} valor={monto} onValor={setMonto} />
        {mueve && <Campo etiqueta="Motivo" value={motivo} maxLength={80} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === 'retiro' ? 'Ej. pago a proveedor de hielo' : 'Ej. sencillo para vuelto'} />}
        {tipo === 'cerrar' && <section className="border-t border-linea pt-4"><h3 className="text-lg font-extrabold">¿Cómo estuvo el día?</h3><p className="mb-3 text-sm text-tinta2">Queda en el reporte y sirve para las estadísticas.</p><ContextoDia dia={dia} onDia={setDia} /></section>}
      </div>
    </Modal>
  )
}
