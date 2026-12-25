import { Printer } from 'lucide-react'
import { Fragment } from 'react'
import { NOMBRE_METODO } from '../../domain/cierre'
import { cobrables, descuentosDeCuenta, desglose, envioDe, totalCuenta } from '../../domain/cuenta'
import type { Cuenta } from '../../domain/types'
import { clp, fechaHora } from '../../lib/formato'
import { nombreUsuario, useStore } from '../../store'
import { Boton, Modal } from '../../ui/kit'

/** Pre-cuenta (sin pagoId) o comprobante de un pago. */
export function Comprobante({ cuenta, titulo, pagoId, onCerrar }: { cuenta: Cuenta; titulo: string; pagoId?: string; onCerrar: () => void }) {
  const s = useStore()
  const pago = cuenta.pagos.find((p) => p.id === pagoId)
  const total = totalCuenta(cuenta)
  const envio = cuenta.app ? 0 : envioDe(cuenta)
  const generales = descuentosDeCuenta(cobrables(cuenta))
  const propina = Math.round(((total - envio) * s.config.propinaPct) / 100)
  const cobrado = pago ? pago.monto + pago.propina + pago.redondeo : 0
  const grupos = [{ id: null as string | null, nombre: 'Compartido' }, ...cuenta.comensales].map((c) => ({ ...c, ls: cobrables(cuenta).filter((l) => l.comensalId === c.id) })).filter((g) => g.ls.length)
  return (
    <Modal titulo={pago ? 'Comprobante' : 'Pre-cuenta'} onCerrar={onCerrar} ancho="max-w-sm" pie={<div className="flex gap-2"><Boton variante="borde" className="flex-1" onClick={() => window.print()}><Printer size={20} /> Imprimir</Boton><Boton className="flex-1" onClick={onCerrar}>Listo</Boton></div>}>
      {pago?.recibido !== undefined && pago.recibido > cobrado && <p className="cifra mb-4 rounded-xl bg-libre p-4 text-center text-2xl font-extrabold text-libre-tx">Vuelto {clp(pago.recibido - cobrado)}</p>}
      <div className="imprimible ticket cifra bg-suave p-4 text-sm">
        <p className="text-center text-base font-extrabold">{s.config.nombreLocal}</p>
        <p className="text-center">{titulo} · Cuenta #{cuenta.folio}</p>
        <p className="text-center">{fechaHora(pago?.fecha ?? new Date().toISOString())}</p>
        <p className="text-center">Atiende {nombreUsuario(s, cuenta.garzonId)}</p>
        <hr className="my-3 border-dashed border-tinta2" />
        {pago ? (
          <dl className="grid grid-cols-[1fr_auto] gap-y-1">
            <dt>{pago.etiqueta}</dt><dd className="text-right">{clp(pago.monto)}</dd>
            {pago.propina > 0 && <><dt>Propina</dt><dd className="text-right">{clp(pago.propina)}</dd></>}
            {pago.redondeo !== 0 && <><dt>Redondeo</dt><dd className="text-right">{clp(pago.redondeo)}</dd></>}
            <dt className="text-base font-extrabold">Pagado</dt><dd className="text-right text-base font-extrabold">{clp(cobrado)}</dd>
            <dt>Medio</dt><dd className="text-right">{NOMBRE_METODO[pago.metodo]}{pago.habitacion && ` ${pago.habitacion}`}</dd>
            {pago.recibido !== undefined && <><dt>Recibido</dt><dd className="text-right">{clp(pago.recibido)}</dd><dt>Vuelto</dt><dd className="text-right">{clp(pago.recibido - cobrado)}</dd></>}
          </dl>
        ) : (
          <>
            {grupos.map((g) => (
              <div key={g.id ?? 'c'} className="mb-2">
                {grupos.length > 1 && <p className="font-bold">{g.nombre}</p>}
                {g.ls.map((l) => (
                  <div key={l.id} className="grid grid-cols-[1fr_auto] gap-x-3">
                    <span>{l.cantidad} {l.nombre}{l.mods.some((m) => m.precio) && <span className="block pl-3">+ {l.mods.filter((m) => m.precio).map((m) => m.nombre).join(', ')}</span>}</span>
                    <span className="text-right">{clp(desglose(l).bruto)}</span>
                    <Rebaja motivo={l.promo?.nombre ?? 'Promoción'} monto={desglose(l).promo} />
                    <Rebaja motivo={l.motivoDescuento ?? 'Descuento'} monto={desglose(l).item} />
                    <Rebaja motivo="Consumo de personal" monto={desglose(l).personal} />
                  </div>
                ))}
              </div>
            ))}
            <hr className="my-3 border-dashed border-tinta2" />
            <dl className="grid grid-cols-[1fr_auto] gap-y-1">
              {generales.length > 0 && (
                <>
                  <dt>Subtotal</dt><dd className="text-right">{clp(total - envio + generales.reduce((a, d) => a + d.monto, 0))}</dd>
                  {generales.map((d) => <Fragment key={d.motivo}><dt className="break-words">{d.motivo}<span className="block text-xs">a toda la cuenta</span></dt><dd className="text-right">−{clp(d.monto)}</dd></Fragment>)}
                </>
              )}
              <dt>Consumo</dt><dd className="text-right">{clp(total - envio)}</dd>
              {envio > 0 && <><dt>Envío</dt><dd className="text-right">{clp(envio)}</dd></>}
              <dt>Propina sugerida {s.config.propinaPct}%</dt><dd className="text-right">{clp(propina)}</dd>
              <dt className="text-base font-extrabold">Total</dt><dd className="text-right text-base font-extrabold">{clp(total + propina)}</dd>
            </dl>
          </>
        )}
        <p className="mt-4 text-center text-xs">Documento interno. No válido como boleta.</p>
      </div>
    </Modal>
  )
}

/** Lo que se rebaja de un producto, justo debajo de él. */
const Rebaja = ({ motivo, monto }: { motivo: string; monto: number }) =>
  monto > 0 ? <><span className="pl-3 break-words">{motivo}</span><span className="text-right">−{clp(monto)}</span></> : null
