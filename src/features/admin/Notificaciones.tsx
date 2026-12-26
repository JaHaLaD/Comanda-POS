import { BellRing, CircleAlert, CircleCheck, Smartphone, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { estadoApp, llamarAtencion, puedeVibrar, puente, sonar, useEquipo, type EstadoApp } from '../../avisos/equipo'
import { TONOS, type Tono } from '../../avisos/tonos'
import { ATIENDE, conRegla, reglaDe, TIPOS_AVISO, type TipoAviso } from '../../domain/avisos'
import { usePuerta } from '../../nube/local'
import { LOCAL } from '../../nube/modo'
import { useStore } from '../../store'
import { avisar } from '../../ui/avisos'
import { Boton, Interruptor, Lista, Panel } from '../../ui/kit'
import { Minutos } from '../../ui/Minutos'

export const Notificaciones = () => (
  <div className="space-y-4">
    <Panel titulo="En este equipo" bajada="Cada celular, tablet o PC guarda su propio sonido."><AvisosEquipo /></Panel>
    <Reglas />
  </div>
)

function Reglas() {
  const { config, perfiles, configurar } = useStore()
  return (
    <Panel titulo="Qué se avisa y a quién" bajada="Vale para todo el local.">
      <ul className="space-y-2">
        {TIPOS_AVISO.map((t) => {
          const r = reglaDe(config, t.id)
          const cambiar = (c: Parameters<typeof conRegla>[2]) => configurar(conRegla(config, t.id as TipoAviso, c))
          const alternar = (id: string) => cambiar({ para: r.para.includes(id) ? r.para.filter((x) => x !== id) : [...r.para, id] })
          return (
            <li key={t.id} className="rounded-2xl border-2 border-linea px-3 pb-1">
              <Interruptor titulo={t.nombre} detalle={t.detalle} activo={r.activo} onCambio={(activo) => cambiar({ activo })} />
              {r.activo && (
                <div className="space-y-3 border-t border-linea py-3">
                  {!t.sinTiempo && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">Avisar a los (minutos)</span>
                      <Minutos key={r.minutos} etiqueta={t.nombre} valor={r.minutos} onValor={(minutos) => cambiar({ minutos })} />
                    </div>
                  )}
                  <div role="group" aria-label={`Quién recibe: ${t.nombre}`} className="flex flex-wrap gap-2">
                    {[{ id: ATIENDE, nombre: 'Quien atiende la mesa' }, ...perfiles].map((p) => {
                      const si = r.para.includes(p.id)
                      return <button key={p.id} type="button" aria-pressed={si} onClick={() => alternar(p.id)} className={`min-h-11 rounded-xl border-2 px-3 text-sm font-semibold ${si ? 'border-accion bg-accion text-accion-tx' : 'border-linea text-tinta2'}`}>{p.nombre}</button>
                    })}
                  </div>
                  {!r.para.length && <p className="text-sm font-semibold text-peligro">Nadie lo recibe. Elige al menos a alguien.</p>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

/** Sonido, vibración y permisos de este equipo. También se abre desde el menú de cada persona, sin entrar a Configuración. */
export function AvisosEquipo() {
  const e = useEquipo()
  const estaciones = useStore((s) => s.estaciones)
  const cambiar = useEquipo.setState
  const probar = async () => {
    if (e.sonido && !(await sonar())) avisar('El navegador no dejó sonar. Toca la pantalla y prueba de nuevo.', 'error')
    else if (!e.sonido) llamarAtencion()
    if (e.sonido && e.vibrar && puedeVibrar) navigator.vibrate([250, 120, 250])
  }
  return (
    <div className="space-y-1">
      <Alcance />
      <Interruptor titulo="Sonido" activo={e.sonido} onCambio={(sonido) => cambiar({ sonido })} />
      {e.sonido && (
        <div className="grid gap-3 pb-2 sm:grid-cols-2">
          <Lista etiqueta="Qué sonido" value={e.tono} onChange={(x) => cambiar({ tono: x.target.value as Tono })}>{TONOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</Lista>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">Volumen</span>
            <span className="flex min-h-12 items-center gap-3"><Volume2 size={20} className="shrink-0" /><input type="range" min={0.1} max={1} step={0.1} value={e.volumen} onChange={(x) => cambiar({ volumen: Number(x.target.value) })} className="h-11 min-w-0 flex-1 accent-(--accion)" /></span>
          </label>
        </div>
      )}
      <Interruptor titulo="Vibración" detalle={puedeVibrar ? undefined : 'Este equipo o su navegador no permite vibrar.'} disabled={!puedeVibrar} activo={e.vibrar && puedeVibrar} onCambio={(vibrar) => cambiar({ vibrar })} />
      <Interruptor titulo="Mantener la pantalla encendida" detalle="Mientras haya alguien trabajando. Gasta más batería." disabled={!puente && !('wakeLock' in navigator)} activo={e.pantalla} onCambio={(pantalla) => cambiar({ pantalla })} />
      <details className="py-2">
        <summary className="cursor-pointer font-semibold">Estaciones que atiende este equipo</summary>
        <p className="text-sm text-tinta2">Para que la barra no suene con lo de cocina.</p>
        {estaciones.map((x) => <Interruptor key={x.id} titulo={x.nombre} activo={!e.sinEstaciones.includes(x.id)} onCambio={(si) => cambiar({ sinEstaciones: si ? e.sinEstaciones.filter((y) => y !== x.id) : [...e.sinEstaciones, x.id] })} />)}
      </details>
      <div className="grid gap-2 pt-1 sm:grid-cols-2">
        <Boton variante="borde" onClick={() => void probar()}><BellRing size={19} /> Probar</Boton>
        {puente && <Boton variante="borde" onClick={() => { puente!.probar(); avisar('Bloquea el teléfono ahora: el aviso llega en 5 segundos.') }}><Smartphone size={19} /> Probar con pantalla bloqueada</Boton>}
      </div>
    </div>
  )
}

const Estado = ({ bien, children }: { bien: boolean; children: string }) => (
  <li className="flex items-center gap-2 font-semibold">{bien ? <CircleCheck size={19} className="shrink-0 text-libre-tx" /> : <CircleAlert size={19} className="shrink-0 text-peligro" />} {children}</li>
)

/** Hasta dónde llega este equipo: solo con la pantalla encendida, o siempre. */
function Alcance() {
  const [app, setApp] = useState<EstadoApp | undefined>(estadoApp)
  const hayApp = usePuerta((p) => p.app)
  useEffect(() => {
    if (!puente) return
    // Los permisos se dan en pantallas de Android: al volver se mira cómo quedaron.
    const t = setInterval(() => setApp(estadoApp()), 1000)
    return () => clearInterval(t)
  }, [])
  if (app) {
    const completa = app.notificaciones && app.bateria
    return (
      <div className="mb-2 rounded-2xl bg-suave p-3">
        <strong className="block">{completa ? 'Avisa siempre, también con la pantalla bloqueada' : 'Falta dar permiso'}</strong>
        <ul className="mt-1 space-y-1 text-sm">
          <Estado bien={app.notificaciones}>Mostrar notificaciones</Estado>
          <Estado bien={app.bateria}>Funcionar con la pantalla bloqueada</Estado>
          <Estado bien={app.conectada}>{app.conectada ? 'Conectada al PC del local' : 'Sin conexión con el PC del local'}</Estado>
        </ul>
        {!app.notificaciones && <Boton className="mt-3 w-full" onClick={() => puente!.pedirPermiso('notificaciones')}>Permitir notificaciones</Boton>}
        {app.notificaciones && !app.bateria && <Boton className="mt-3 w-full" onClick={() => puente!.pedirPermiso('bateria')}>Permitir con pantalla bloqueada</Boton>}
        <p className="mt-2 text-sm text-tinta2">Con la pantalla bloqueada, el volumen es el de las notificaciones del teléfono.</p>
      </div>
    )
  }
  const android = /android/i.test(navigator.userAgent)
  const iphone = /iphone|ipad/i.test(navigator.userAgent)
  return (
    <div className="mb-2 rounded-2xl bg-suave p-3">
      <strong className="block">Avisa con Comanda abierta y la pantalla encendida</strong>
      <p className="mt-1 text-sm text-tinta2">
        {iphone ? 'En iPhone y iPad no vibra, y el modo silencio puede apagar el sonido.' : LOCAL ? 'Para recibir avisos con la pantalla bloqueada hace falta la app de Comanda para Android.' : 'La app de Android, que avisa con la pantalla bloqueada, viene con la versión instalada en el PC del local.'}
      </p>
      {LOCAL && hayApp && !iphone && (android ? (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Instalar la app en este teléfono</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Descarga la app y ábrela. Android pedirá permiso para instalar desde el navegador.</li>
            <li>Pide a un administrador un código en <strong>Configuración → Servidor y equipos → Autorizar otro equipo</strong>. La app cuenta como un equipo nuevo.</li>
            <li>Escribe el código, entra con tu PIN y acepta los dos permisos.</li>
          </ol>
          <a href="/api/comanda.apk" download className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accion px-4 font-bold text-accion-tx"><Smartphone size={19} /> Descargar la app</a>
        </details>
      ) : <p className="mt-2 text-sm font-semibold">Abre esta misma pantalla en el teléfono Android para instalarla.</p>)}
    </div>
  )
}
