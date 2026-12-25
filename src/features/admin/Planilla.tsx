import { FileDown, FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { armarPlanilla, revisarPlanilla, type FilaPlan, type Plan } from '../../domain/planilla'
import { armarRecetas, esDeRecetas, revisarRecetas, sinExistencias } from '../../domain/recetas'
import { conPlantilla, PLANTILLAS, type IdPlantilla } from '../../domain/plantillas'
import { paraTraspasar } from '../../domain/traspaso'
import { plural } from '../../lib/formato'
import { escribirXlsx, leerXlsx, type Hoja } from '../../lib/xlsx'
import { traspasar, usePuerta } from '../../nube/local'
import { LOCAL } from '../../nube/modo'
import { sincronizarAhora } from '../../nube/sincronizar'
import { useStore } from '../../store'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { avisar, confirmar, resultado } from '../../ui/avisos'
import { Boton, Modal, Panel } from '../../ui/kit'
import { ElegirPlantilla } from './Plantillas'

export const CargarDatos = () => <div className="space-y-4"><Excel /><OtraCarta /></div>

const GRUPOS: { tipo: FilaPlan['tipo']; uno: string; varios: string; clase: string }[] = [
  { tipo: 'error', uno: 'fila con error, no se carga', varios: 'filas con error, no se cargan', clase: 'text-peligro' },
  { tipo: 'cambia', uno: 'cambia', varios: 'cambian', clase: '' },
  { tipo: 'nuevo', uno: 'nuevo', varios: 'nuevos', clase: '' },
  { tipo: 'falta', uno: 'incompleto, queda para después', varios: 'incompletos, quedan para después', clase: 'text-tinta2' },
]

function Excel() {
  const s = useStore()
  const archivo = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<Plan>()
  const [advertir, setAdvertir] = useState(true)
  const descargar = (nombre: string, hojas: Hoja[]) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([escribirXlsx(hojas)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    a.download = nombre
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  const abrir = async (f: File) => {
    if (f.size > 10 * 1024 * 1024) return resultado('El archivo es demasiado grande.')
    try {
      const hojas = leerXlsx(new Uint8Array(await f.arrayBuffer()))
      const p = (esDeRecetas(hojas) ? revisarRecetas : revisarPlanilla)(hojas, useStore.getState())
      if ('error' in p) return resultado(p.error)
      setAdvertir(true)
      setPlan(p)
    } catch { resultado('No se pudo leer. Guárdalo como «Libro de Excel (.xlsx)» y sin contraseña.') }
  }
  const listos = !plan ? 0 : plan.recetas ? plan.filas.filter((f) => f.tipo === 'nuevo' || f.tipo === 'cambia').length : plan.productos.length + plan.insumos.length + plan.mesas.length
  const sinStock = plan?.recetas && s.config.stockCero === 'bloquear' ? sinExistencias(plan, s) : []
  const cargar = async () => {
    if (plan!.mesas.length) {
      const id = await pedirAutorizacion({ permiso: 'aut_editar_plano', detalle: `Cargar ${plural(plan!.mesas.length, 'mesa', 'mesas')} desde Excel` })
      if (!id || !resultado(s.abrirEdicionPlano(id))) return
    }
    const bien = resultado(s.importarPlanilla(plan!), `${plural(listos, plan!.recetas ? 'cambio cargado' : 'fila cargada', plan!.recetas ? 'cambios cargados' : 'filas cargadas')}`)
    s.cerrarEdicionPlano()
    if (bien && sinStock.length && advertir) s.configurar({ stockCero: 'advertir' })
    if (bien) setPlan(undefined)
  }
  return (
    <Panel titulo="Planilla de Excel" bajada="Agrega o cambia muchos productos, precios, insumos y mesas de una vez.">
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-tinta2">
        <li>Descarga la planilla: ya viene con lo que tienes hoy.</li>
        <li>Edítala en Excel o en Hojas de cálculo de Google y guárdala como .xlsx.</li>
        <li>Cárgala. Verás qué va a cambiar antes de guardar.</li>
      </ol>
      <div className="grid gap-2 sm:grid-cols-2">
        <Boton variante="borde" onClick={() => descargar('comanda-carta.xlsx', armarPlanilla(s))}><FileDown size={20} /> Descargar planilla</Boton>
        <Boton onClick={() => archivo.current?.click()}><FileUp size={20} /> Cargar planilla</Boton>
      </div>
      {s.productos.length > 0 && (
        <div className="mt-4 rounded-xl bg-suave p-3">
          <h3 className="text-lg">Recetas y costos</h3>
          <p className="mb-3 text-sm text-tinta2">Otra planilla, para anotar qué lleva cada producto y cuánto cuestan sus insumos. Así Comanda sabe cuánto deja cada venta. Llena las celdas amarillas y cárgala con el mismo botón de arriba, completa o por partes.</p>
          <Boton variante="borde" className="w-full" onClick={() => descargar('comanda-recetas.xlsx', armarRecetas(s))}><FileDown size={20} /> Descargar recetas</Boton>
        </div>
      )}
      <input ref={archivo} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" aria-label="Planilla de Excel" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void abrir(f) }} />
      {plan && (
        <Modal titulo="Revisa antes de cargar" ancho="max-w-2xl" onCerrar={() => setPlan(undefined)} pie={<Boton className="w-full" disabled={!listos} onClick={() => void cargar()}>{listos ? `Cargar ${plan.recetas ? plural(listos, 'cambio', 'cambios') : plural(listos, 'fila', 'filas')}` : 'No hay nada que cargar'}</Boton>}>
          {plan.iguales > 0 && <p className="mb-3 text-tinta2">{plural(plan.iguales, 'fila queda igual', 'filas quedan igual')}.</p>}
          {!plan.filas.length && <p className="font-semibold">La planilla dice lo mismo que Comanda.</p>}
          {sinStock.length > 0 && (
            <div className="mb-4 rounded-xl border-2 border-peligro p-3">
              <p className="font-semibold">{plural(sinStock.length, 'insumo quedará en 0', 'insumos quedarán en 0')}</p>
              <p className="text-sm text-tinta2">Hoy Comanda bloquea la venta sin stock, así que no podrías vender los productos que los usan.</p>
              <label className="mt-2 flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" className="size-5 shrink-0 accent-(--accion)" checked={advertir} onChange={(e) => setAdvertir(e.target.checked)} /> Permitir vender aunque falte stock</label>
            </div>
          )}
          <div className="space-y-5">
            {GRUPOS.map((g) => {
              const filas = plan.filas.filter((f) => f.tipo === g.tipo)
              return filas.length > 0 && (
                <section key={g.tipo}>
                  <h3 className={`mb-1 text-lg ${g.clase}`}>{plural(filas.length, g.uno, g.varios)}</h3>
                  <ul className="divide-y divide-linea">
                    {filas.map((f) => (
                      <li key={`${f.hoja}${f.fila}`} className="py-2 break-words"><strong>{f.nombre}</strong> <span className="text-sm text-tinta2">{f.hoja}, fila {f.fila}</span><span className={`block text-sm ${g.clase || 'text-tinta2'}`}>{f.detalle}</span></li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        </Modal>
      )}
    </Panel>
  )
}

function OtraCarta() {
  const s = useStore()
  const practica = usePuerta((p) => p.practica)
  const [id, setId] = useState<IdPlantilla>('via_veneto')
  const [ocupado, setOcupado] = useState(false)
  const cambiar = async () => {
    const { nombre } = PLANTILLAS.find((p) => p.id === id)!
    if (LOCAL && s.sinc.cola.length) return resultado('Espera a que se envíen los cambios pendientes.')
    if (!(await confirmar({
      titulo: `¿Cambiar a «${nombre}»?`, accion: 'Reemplazar', peligro: true,
      detalle: `Se reemplazan carta, inventario, promociones, estaciones, mesas y nombre del local, y se borran las ventas, cajas y reservas${LOCAL ? '. Antes se guarda una copia' : ' de este dispositivo'}. Las personas y sus PIN no cambian.`,
    }))) return
    if (!LOCAL) return void resultado(s.usarPlantilla(id), `Ahora usas «${nombre}»`)
    setOcupado(true)
    const envio = paraTraspasar({ ...conPlantilla(s, id), usuarios: [], perfiles: [] }, false)
    let r = await traspasar(envio, false)
    if ('error' in r && r.codigo === 'abiertas' && await confirmar({ titulo: 'Hay cuentas abiertas', detalle: `${r.error} Quedan solo en la copia.`, accion: 'Descartarlas y reemplazar', peligro: true })) r = await traspasar(envio, true)
    setOcupado(false)
    if ('error' in r) return resultado(r.error)
    avisar(`Ahora usas «${nombre}». Lo anterior quedó en una copia.`)
    void sincronizarAhora()
  }
  return (
    <Panel titulo="Cambiar por otra carta" bajada="Reemplaza todo por una carta lista. Úsalo antes de abrir, no con el local funcionando.">
      {practica ? <p className="text-tinta2">Termina la práctica para cambiar la carta del local.</p> : (
        <div className="space-y-4">
          <ElegirPlantilla titulo="Elige una" valor={id} onCambio={setId} />
          <Boton variante="peligro" className="w-full" disabled={ocupado} onClick={() => void cambiar()}>{ocupado ? 'Un momento…' : 'Reemplazar la carta'}</Boton>
        </div>
      )}
    </Panel>
  )
}
