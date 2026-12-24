import { ArrowDownToLine, ArrowUpFromLine, Lock, Printer } from 'lucide-react'
import { useState } from 'react'
import { destinoDe, saldos, sobrepagada } from '../../domain/cuenta'
import { jornadaDe } from '../../domain/tiempo'
import type { Canal, Cuenta, MetodoPago } from '../../domain/types'
import { clp, fechaHora, hora } from '../../lib/formato'
import { nombreUsuario, useStore } from '../../store'
import { efectivoEsperado } from '../../store/admin'
import { cajaAbierta } from '../../store/base'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { avisar, resultado } from '../../ui/avisos'
import { useAhora } from '../../ui/hooks'
import { Boton, BotonIcono, Campo, CampoNumero, Modal, Pagina, Panel, Vacio } from '../../ui/kit'
import { Comprobante } from '../cobro/Comprobante'
import { NOMBRE_METODO } from '../cobro/Pagar'

const NOMBRE_CANAL: Record<Canal, string> = { mesa: 'Mesas', mostrador: 'Mostrador', delivery: 'Delivery', retiro: 'Retiro', habitacion: 'Habitaciones' }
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
  const [papel, setPapel] = useState<{ cuenta: Cuenta; pagoId: string } | null>(null)
  const nombreDe = (c: Cuenta) => destinoDe(c, s.mesas.find((m) => m.id === c.mesaId)?.nombre)

  const pagos = s.cuentas.flatMap((c) => c.pagos.map((p) => ({ p, c }))).filter((x) => x.p.jornada === jornada).sort((a, b) => b.p.fecha.localeCompare(a.p.fecha))
  const ventas = pagos.reduce((a, x) => a + x.p.monto, 0)
  const propinas = pagos.reduce((a, x) => a + x.p.propina, 0)
  const porMetodo = sumaPor(pagos.map((x) => ({ k: x.p.metodo as MetodoPago, n: x.p.monto + x.p.propina + x.p.redondeo })))
  const porCanal = sumaPor(pagos.map((x) => ({ k: x.c.canal, n: x.p.monto })))
  const porGarzon = sumaPor(pagos.map((x) => ({ k: x.c.garzonId, n: x.p.propina })))
  const cola = s.cuentas.filter((c) => c.boleta === 'pendiente_envio').length
  const cajasAbiertas = s.cajas.filter((c) => !c.cerradaEn).length
  const pagadasDeMas = s.cuentas.filter((c) => c.pagos.some((p) => p.jornada === jornada) && sobrepagada(c))
  const anteriores = s.cajas.filter((c) => c.cerradaEn).slice(0, 5)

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
        <Dato nombre="Ventas de la jornada" valor={clp(ventas)} />
        <Dato nombre="Propinas de la jornada" valor={clp(propinas)} />
        <Dato nombre="Efectivo en el cajón" valor={caja ? clp(efectivoEsperado(s, caja.id)) : '—'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel titulo="Por medio de pago" bajada="Incluye propinas"><Filas filas={porMetodo.map(([k, n]) => [NOMBRE_METODO[k], n])} /></Panel>
        <Panel titulo="Por canal"><Filas filas={porCanal.map(([k, n]) => [NOMBRE_CANAL[k], n])} /></Panel>
        <Panel titulo="Propinas" bajada={s.config.propinas === 'comun' ? 'Fondo común, en partes iguales entre quienes atendieron' : 'Individual por garzón'}>
          <Filas filas={porGarzon.map(([k, n]) => [nombreUsuario(s, k), s.config.propinas === 'comun' ? Math.floor(propinas / porGarzon.length) : n])} />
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
      {anteriores.length > 0 && (
        <Panel titulo="Cierres anteriores">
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
      {dialogo && <DialogoCaja tipo={dialogo} onCerrar={() => setDialogo(null)} />}
      {papel && <Comprobante cuenta={papel.cuenta} titulo={nombreDe(papel.cuenta)} pagoId={papel.pagoId} onCerrar={() => setPapel(null)} />}
    </Pagina>
  )
}

const Dato = ({ nombre, valor }: { nombre: string; valor: string }) => (
  <div className="rounded-2xl bg-panel p-4"><p className="text-sm text-tinta2">{nombre}</p><p className="cifra text-3xl font-extrabold">{valor}</p></div>
)
const Filas = ({ filas }: { filas: [string, number][] }) =>
  filas.length ? <dl className="cifra grid grid-cols-[1fr_auto] gap-y-2">{filas.map(([k, n]) => <div key={k} className="contents"><dt>{k}</dt><dd className="text-right font-bold">{clp(n)}</dd></div>)}</dl> : <p className="text-tinta2">Sin movimientos.</p>

const TEXTOS = {
  abrir: ['Abrir caja', 'Efectivo inicial', 'Abrir caja'], retiro: ['Retiro de efectivo', 'Monto a retirar', 'Pedir autorización'],
  ingreso: ['Ingreso de efectivo', 'Monto que ingresa', 'Registrar ingreso'], cerrar: ['Cerrar caja', 'Efectivo contado', 'Cerrar caja'],
} as const

function DialogoCaja({ tipo, onCerrar }: { tipo: keyof typeof TEXTOS; onCerrar: () => void }) {
  const s = useStore()
  const [monto, setMonto] = useState(0)
  const [motivo, setMotivo] = useState('')
  const [titulo, etiqueta, accion] = TEXTOS[tipo]
  const mueve = tipo === 'retiro' || tipo === 'ingreso'
  const caja = cajaAbierta(s)
  const seguir = async () => {
    let e: string | undefined
    if (tipo === 'abrir') e = s.abrirCaja(monto)
    else if (tipo === 'cerrar') e = s.cerrarCaja(monto)
    else if (tipo === 'ingreso') e = s.moverEfectivo('ingreso', monto, motivo)
    else {
      if (!monto || !motivo.trim()) return avisar('Indica el monto y el motivo.', 'error')
      const id = await pedirAutorizacion({ permiso: 'aut_retiro', detalle: motivo.trim(), monto })
      if (!id) return
      e = s.moverEfectivo('retiro', monto, motivo, id)
    }
    if (resultado(e, { abrir: 'Caja abierta', cerrar: 'Caja cerrada', ingreso: 'Ingreso registrado', retiro: 'Retiro registrado' }[tipo])) onCerrar()
  }
  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-md" bajada={tipo === 'cerrar' && caja ? 'Cuenta el efectivo del cajón. La diferencia queda registrada al cerrar.' : undefined} pie={<Boton tam="lg" className="w-full" onClick={seguir}>{accion}</Boton>}>
      <div className="space-y-4">
        <CampoNumero etiqueta={etiqueta} valor={monto} onValor={setMonto} />
        {mueve && <Campo etiqueta="Motivo" value={motivo} maxLength={80} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === 'retiro' ? 'Ej. pago a proveedor de hielo' : 'Ej. sencillo para vuelto'} />}
      </div>
    </Modal>
  )
}
