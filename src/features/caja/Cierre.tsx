import { Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cobrosTardios, NOMBRE_CANAL, NOMBRE_METODO, textoCierre, venceEn, verDiferencia, verJornada } from '../../domain/cierre'
import { verContexto } from '../../domain/dias'
import type { Cierre } from '../../domain/types'
import { clp, fechaHora, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { Boton, Modal } from '../../ui/kit'

/** Reporte de cierre en pantalla; al imprimir sale la versión en texto para papel de 80 mm. */
export function ReporteCierre({ cierre: c, onCerrar }: { cierre: Cierre; onCerrar: () => void }) {
  const tardios = useStore((s) => cobrosTardios(c, s))
  const i = c.inventario
  const urgente = i.criticos.length + i.porVencer.length > 0
  return (
    <>
      <Modal
        titulo={c.alcance === 'jornada' ? 'Cierre de la jornada' : 'Cierre de caja'} bajada={`${verJornada(c.jornada)} · ${c.responsable}`} onCerrar={onCerrar} ancho="max-w-2xl"
        pie={<div className="flex gap-2"><Boton variante="borde" className="flex-1" onClick={() => window.print()}><Printer size={20} /> Imprimir</Boton><Boton className="flex-1" onClick={onCerrar}>Listo</Boton></div>}
      >
        <div className="space-y-6">
          {c.contexto && verContexto(c.contexto) && <p className="rounded-xl bg-suave p-3 font-semibold">{verContexto(c.contexto)}</p>}
          {tardios > 0 && <p role="status" className="rounded-xl border-2 border-peligro p-3 font-semibold">Después de este cierre llegaron cobros por {clp(tardios)} de un equipo que estaba sin conexión. No están en el reporte.</p>}
          {c.arqueos.map((a, n) => {
            const dif = a.contado - a.esperado
            return (
              <Bloque key={a.id} titulo={c.arqueos.length > 1 ? `Efectivo · caja ${n + 1}` : 'Efectivo'} detalle={`Cerró ${a.cerradaPor}, ${fechaHora(a.cerradaEn)}`}>
                <p className={`cifra mb-3 rounded-xl p-4 text-center text-2xl font-extrabold ${dif ? 'border-2 border-peligro text-peligro' : 'bg-libre text-libre-tx'}`}>{verDiferencia(dif)}</p>
                <Tabla filas={[
                  ['Inicial', a.inicial], ['Ventas en efectivo', a.ventas], ...(a.propinas ? [['Propinas en efectivo', a.propinas] as Fila] : []), ...(a.redondeo ? [['Redondeo', a.redondeo] as Fila] : []),
                  ...(a.ingresos ? [['Ingresos', a.ingresos] as Fila] : []), ...(a.retiros ? [['Retiros', -a.retiros] as Fila] : []), ...(a.repartidores ? [['Pagado a repartidores', -a.repartidores] as Fila] : []), ...(a.difReparto ? [[a.difReparto > 0 ? 'Sobró al rendir reparto' : 'Faltó al rendir reparto', a.difReparto] as Fila] : []), ['Debía haber', a.esperado, true], ['Se contó', a.contado, true],
                ]} />
              </Bloque>
            )
          })}
          <Bloque titulo="Ventas" detalle={plural(c.cuentas, 'cuenta cerrada', 'cuentas cerradas')}>
            <Tabla filas={[
              ...c.medios.map((m): Fila => [NOMBRE_METODO[m.metodo], m.ventas]), ['Total ventas', c.ventas, true],
              ...(c.canales.length > 1 ? c.canales.map((x): Fila => [`Por ${NOMBRE_CANAL[x.canal].toLowerCase()}`, x.monto]) : []),
              ...(c.descuentos ? [['Descuentos dados', c.descuentos] as Fila] : []), ...(c.anulados.cantidad ? [[`Anulados (${c.anulados.cantidad})`, c.anulados.monto] as Fila] : []),
            ]} />
          </Bloque>
          <Bloque titulo="Propinas" detalle={c.propinas.modo === 'comun' ? 'Fondo común, en partes iguales' : 'Individual por garzón'}>
            <Tabla filas={[...c.propinas.personas.map((x): Fila => [x.nombre, x.monto]), ['Total propinas', c.propina, true]]} />
          </Bloque>
          {(!!c.repartidores?.length || !!c.envios) && (
            <Bloque titulo="Reparto" detalle={c.envios ? `Envíos cobrados: ${clp(c.envios)}, incluidos en las ventas` : undefined}>
              {(c.repartidores ?? []).map((x) => (
                <div key={x.nombre} className="mb-3 last:mb-0">
                  <p className="font-bold">{x.nombre} · {plural(x.entregas, 'entrega', 'entregas')}</p>
                  <Tabla filas={[['Cobró en efectivo', x.efectivo], ['Se le pagó', x.pago], ...(x.diferencia ? [[x.diferencia > 0 ? 'Sobró' : 'Faltó', x.diferencia] as Fila] : [])]} />
                </div>
              ))}
            </Bloque>
          )}
          {!!c.apps?.length && (
            <Bloque titulo="Apps externas" detalle="La app lo deposita después: no está en el cajón.">
              {c.apps.map((x) => (
                <div key={x.nombre} className="mb-3 last:mb-0">
                  <p className="font-bold">{x.nombre} · {plural(x.pedidos, 'pedido', 'pedidos')}</p>
                  <Tabla filas={[['Venta', x.bruto], ['Comisión', -x.comision], ['Por recibir', x.bruto - x.comision, true]]} />
                </div>
              ))}
            </Bloque>
          )}
          <Bloque titulo="Productos vendidos">
            {c.productos.length ? c.productos.map((k) => (
              <div key={k.categoria} className="mb-4 last:mb-0">
                <p className="cifra flex justify-between gap-3 border-b-2 border-tinta pb-1 font-bold"><span className="min-w-0 break-words">{k.categoria}</span><span>{clp(k.monto)}</span></p>
                <ul className="divide-y divide-linea">
                  {k.items.map((x) => <li key={x.nombre} className="cifra flex gap-3 py-1.5"><strong className="w-10 shrink-0 text-right">{x.cantidad}x</strong><span className="min-w-0 flex-1 break-words">{x.nombre}</span><span>{clp(x.monto)}</span></li>)}
                </ul>
              </div>
            )) : <p className="text-tinta2">Sin ventas.</p>}
          </Bloque>
          <Bloque titulo="Inventario y reposición">
            {!i.insumos ? <p className="text-tinta2">Todavía no hay insumos cargados.</p> : !urgente && !i.bajos.length ? <p className="rounded-xl bg-libre p-3 font-bold text-libre-tx">[OK] Inventario óptimo: todo está sobre el mínimo.</p> : (
              <div className="space-y-4">
                {urgente && (
                  <div className="rounded-xl border-2 border-peligro p-3">
                    <p className="font-bold text-peligro">[X] Crítico, agotado o por vencer</p>
                    <p className="text-sm text-tinta2">Comprar antes de abrir el próximo turno.</p>
                    <Insumos xs={i.criticos} />
                    <ul className="divide-y divide-linea">{i.porVencer.map((x, n) => <li key={n} className="flex flex-wrap justify-between gap-x-3 py-2"><strong>{x.nombre}</strong><span className="font-semibold text-peligro">{venceEn(x.dias)} · {x.cantidad} aprox.</span></li>)}</ul>
                  </div>
                )}
                {i.bajos.length > 0 && <div className="rounded-xl border-2 border-[#ffd23f] p-3"><p className="font-bold">[!] Stock bajo: comprar pronto</p><Insumos xs={i.bajos} /></div>}
              </div>
            )}
          </Bloque>
        </div>
      </Modal>
      {createPortal(<div className="hoja-comandas" aria-hidden><pre>{textoCierre(c)}</pre></div>, document.body)}
    </>
  )
}

type Fila = [string, number, true?]
const Bloque = ({ titulo, detalle, children }: { titulo: string; detalle?: string; children: ReactNode }) => (
  <section><h3 className="text-lg font-extrabold">{titulo}</h3>{detalle && <p className="text-sm text-tinta2">{detalle}</p>}<div className="mt-2">{children}</div></section>
)
const Tabla = ({ filas }: { filas: Fila[] }) => (
  <dl className="cifra">{filas.map(([k, n, fuerte]) => <div key={k} className={`flex justify-between gap-3 py-1 ${fuerte ? 'border-t border-linea font-extrabold' : ''}`}><dt className="min-w-0 break-words">{k}</dt><dd>{clp(n)}</dd></div>)}</dl>
)
const Insumos = ({ xs }: { xs: Cierre['inventario']['bajos'] }) => (
  <ul className="divide-y divide-linea">
    {xs.map((x) => <li key={x.nombre} className="flex flex-wrap justify-between gap-x-3 py-2"><span><strong>{x.nombre}</strong><span className="block text-sm text-tinta2">{x.agotado ? 'Agotado' : `Queda ${x.stock}`} · mínimo {x.minimo}</span></span><strong className="cifra">Comprar {x.comprar}</strong></li>)}
  </ul>
)
