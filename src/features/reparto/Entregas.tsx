import { plural, clp } from '../../lib/formato'
import { rendicionDe } from '../../domain/reparto'
import { useStore } from '../../store'
import { Pagina, Panel, Vacio } from '../../ui/kit'
import { ParadaFila } from './Salidas'

/** Lo que ve un repartidor en su celular, dentro del wifi del local. */
export function Entregas() {
  const s = useStore()
  const mias = s.salidas.filter((x) => !x.rendidaEn && x.conductorId === s.usuarioId)
  return (
    <Pagina titulo="Mis entregas" bajada="Marca cada una dentro del wifi del local. Fuera de él, tus cambios se envían al volver.">
      {mias.length ? mias.map((x) => {
        const r = rendicionDe(x, s.cuentas)
        return (
          <Panel key={x.id} titulo={plural(x.paradas.length, 'pedido', 'pedidos')} bajada={x.cambio ? `Llevas ${clp(x.cambio)} para vuelto` : undefined}>
            <ul className="space-y-3">{x.paradas.map((p) => <ParadaFila key={p.id} salida={x} parada={p} ruta />)}</ul>
            {!r.faltan && <p className="cifra mt-4 rounded-xl bg-libre p-3 font-bold text-libre-tx">{r.debe < 0 ? `La caja te paga ${clp(-r.debe)}` : `Entrega ${clp(r.debe)} en caja`}</p>}
          </Panel>
        )
      }) : <Vacio>No tienes pedidos para repartir.</Vacio>}
    </Pagina>
  )
}
