import { Zap } from 'lucide-react'
import { useState } from 'react'
import { sumar, unidades, vigentes } from '../../domain/cuenta'
import { abierta } from '../../domain/mesas'
import { clp, hora, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { ir } from '../../ui/hooks'
import { Boton, Campo, Pagina, Panel, Vacio } from '../../ui/kit'

export function VentaRapida() {
  const { cuentas, crearPedido } = useStore()
  const [nombre, setNombre] = useState('')
  const abiertas = cuentas.filter((c) => c.canal === 'mostrador' && abierta(c))
  const vacia = abiertas.find((c) => !c.lineas.length && !c.cliente)
  const empezar = () => ir(`cuenta/${!nombre.trim() && vacia ? vacia.id : crearPedido('mostrador', nombre.trim() ? { nombre: nombre.trim() } : undefined)}`)
  const lista = abiertas.filter((c) => c.lineas.length)
  return (
    <Pagina titulo="Venta rápida" bajada="Cobro directo en barra o mostrador, sin abrir mesa. La comanda sale a preparación al pagar.">
      <Panel>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); empezar() }}>
          <Campo etiqueta="Nombre para llamar (opcional)" className="min-w-48 flex-1" placeholder="Ej. Camila" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <Boton type="submit" tam="lg" className="w-full sm:w-auto"><Zap /> Nueva venta</Boton>
        </form>
      </Panel>
      <Panel titulo="Ventas sin cerrar">
        {lista.length ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {lista.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => ir(`cuenta/${c.id}`)} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl bg-suave px-4 text-left">
                  <span><strong>{c.cliente?.nombre ?? `Venta #${c.folio}`}</strong><span className="cifra block text-sm text-tinta2">{hora(c.abiertaEn)} · {plural(unidades(vigentes(c)), 'ítem', 'ítems')}</span></span>
                  <span className="cifra text-lg font-bold">{clp(sumar(vigentes(c)))}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <Vacio>No hay ventas a medias.</Vacio>}
      </Panel>
    </Pagina>
  )
}
