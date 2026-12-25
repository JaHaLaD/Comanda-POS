import { FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { leerArchivo, paraTraspasar } from '../../domain/traspaso'
import type { Datos } from '../../domain/types'
import { fechaCorta, plural } from '../../lib/formato'
import { traspasar } from '../../nube/local'
import { sincronizarAhora } from '../../nube/sincronizar'
import { resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { Boton, Modal, Panel } from '../../ui/kit'

/** Trae al PC del local lo que se cargó en la versión anterior. */
export function Traspaso() {
  const archivo = useRef<HTMLInputElement>(null)
  const [datos, setDatos] = useState<Datos>()
  const [conVentas, setConVentas] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [hayAbiertas, setHayAbiertas] = useState(false)
  const [error, setError] = useState<string>()
  const [listo, setListo] = useState<{ sinPin: string[]; copia: string }>()
  const abrir = async (f: File) => {
    const d = leerArchivo(await f.text())
    if ('error' in d) return resultado(d.error)
    setError(undefined)
    setHayAbiertas(false)
    setConVentas(false)
    setDatos(d)
  }
  const traer = async (descartar = false) => {
    setOcupado(true)
    setError(undefined)
    const r = await traspasar(paraTraspasar(datos!, conVentas), descartar)
    setOcupado(false)
    if ('error' in r) { setHayAbiertas(r.codigo === 'abiertas'); return setError(r.error) }
    setDatos(undefined)
    setListo(r)
    void sincronizarAhora()
  }
  const abiertas = datos?.cuentas.filter((c) => c.estado === 'abierta' || c.estado === 'pidiendo_cuenta').length ?? 0
  const dias = datos?.cuentas.map((c) => c.abiertaEn).sort() ?? []
  return (
    <Panel titulo="Traer datos de la versión anterior" bajada="Pasa a este PC la carta, las mesas y lo demás que cargaste en la versión de internet.">
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-tinta2">
        <li>En la versión anterior, entra a Configuración → Pruebas y respaldo y toca <strong className="text-tinta">Descargar respaldo</strong>.</li>
        <li>Toca el botón de abajo y elige ese archivo.</li>
      </ol>
      <Boton variante="borde" className="w-full" onClick={() => archivo.current?.click()}><FileUp size={20} /> Elegir archivo</Boton>
      <input ref={archivo} type="file" accept="application/json,.json" className="hidden" aria-label="Archivo de la versión anterior" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void abrir(f) }} />
      {datos && (
        <Modal
          titulo="¿Qué quieres traer?" ancho="max-w-md" onCerrar={() => { if (!ocupado) setDatos(undefined) }}
          pie={
            <div className="w-full">
              <p role="alert" className="mb-3 font-semibold text-peligro empty:hidden">{error}</p>
              <Boton variante={hayAbiertas ? 'peligro' : undefined} className="w-full" disabled={ocupado} onClick={() => void traer(hayAbiertas)}>{ocupado ? 'Trayendo… no cierres esta pantalla' : hayAbiertas ? 'Descartar cuentas abiertas y traer' : 'Reemplazar y traer'}</Boton>
            </div>
          }
        >
          <p className="rounded-xl bg-suave p-3"><strong className="block break-words">{datos.config.nombreLocal}</strong>
            {plural(datos.productos.length, 'producto', 'productos')} · {plural(datos.mesas.length, 'mesa', 'mesas')} · {plural(datos.insumos.length, 'insumo', 'insumos')} · {plural(datos.usuarios.filter((u) => u.activo).length, 'persona', 'personas')} · {plural(datos.cuentas.length, 'cuenta', 'cuentas')}
            {dias.length > 0 && <span className="block text-sm text-tinta2">Cuentas del {fechaCorta(dias[0])} al {fechaCorta(dias[dias.length - 1])}</span>}
          </p>
          <fieldset className="mt-4 space-y-2">
            <legend className="sr-only">Qué traer</legend>
            {([[false, 'Empezar sin ventas', 'Carta, mesas, inventario, promociones, configuración y personas. Lo mejor si lo vendido eran pruebas.'], [true, 'Traer todo, con las ventas', `Además cuentas, cajas, reservas y autorizaciones que estén en el archivo.${abiertas ? ` Incluye ${plural(abiertas, 'cuenta abierta', 'cuentas abiertas')}.` : ''}`]] as const).map(([v, t, d]) => (
              <label key={t} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-3 ${conVentas === v ? 'border-accion bg-suave' : 'border-linea'}`}>
                <input type="radio" name="que" checked={conVentas === v} onChange={() => setConVentas(v)} className="mt-1 size-5 shrink-0 accent-(--accion)" />
                <span><strong className="block">{t}</strong><span className="block text-sm text-tinta2">{d}</span></span>
              </label>
            ))}
          </fieldset>
          <p className="mt-4 text-sm font-semibold">Se reemplaza lo que hay ahora en este servidor, incluidas sus ventas. Antes se guarda una copia. Tu PIN y los de quienes ya entran aquí no cambian.</p>
        </Modal>
      )}
      {listo && (
        <Modal titulo="Datos traspasados" ancho="max-w-md" onCerrar={() => setListo(undefined)} pie={<Boton className="w-full" onClick={() => { setListo(undefined); if (listo.sinPin.length) ir('equipo') }}>{listo.sinPin.length ? 'Ir a Equipo' : 'Listo'}</Boton>}>
          <p>Los demás equipos se actualizan solos en unos segundos.</p>
          {listo.sinPin.length > 0 && <><p className="mt-3 font-semibold">Falta asignar un PIN a:</p><ul className="mt-1 list-disc pl-5">{listo.sinPin.map((x) => <li key={x}>{x}</li>)}</ul></>}
          <p className="mt-3 text-sm break-words text-tinta2">Lo que había antes quedó en la copia «{listo.copia}», junto a los demás respaldos.</p>
        </Modal>
      )}
    </Panel>
  )
}
