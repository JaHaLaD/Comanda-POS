import { BellRing, ChevronDown, LogOut, Lock, Menu, Moon, Sun, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ocupacion } from '../domain/mesas'
import { jornadaDe } from '../domain/tiempo'
import { entrar, salir } from '../nube/equipo'
import { useStore, useUsuario } from '../store'
import { confirmar, resultado } from '../ui/avisos'
import { useAhora, useTema } from '../ui/hooks'
import { Boton, BotonIcono, Modal } from '../ui/kit'
import { PinPad } from '../ui/PinPad'
import { Alertas } from './Alertas'
import { EstadoNube } from './EstadoNube'
import type { Modulo } from './modulos'
import { AvisosEquipo } from '../features/admin/Notificaciones'

export function Armazon({ modulos, actual, onIr, children }: { modulos: Modulo[]; actual?: string; onIr: (id: string) => void; children: ReactNode }) {
  const usuario = useUsuario()!
  const simple = useStore((s) => s.perfiles.find((p) => p.id === usuario.perfilId)?.vistaSimple)
  const [menu, setMenu] = useState(false)
  const enlaces = (alElegir?: () => void) =>
    modulos.map(({ id, nombre, Icono }) => (
      <button
        key={id} type="button" aria-current={id === actual ? 'page' : undefined}
        onClick={() => { onIr(id); alElegir?.() }}
        className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-semibold transition ${id === actual ? 'bg-accion text-accion-tx' : 'text-tinta2 hover:bg-suave hover:text-tinta'}`}
      >
        <Icono size={21} /> {nombre}
      </button>
    ))

  return (
    <div className="flex min-h-[calc(100dvh-var(--aviso))] flex-col">
      <Encabezado menu={!simple && modulos.length > 1 ? () => setMenu(true) : undefined} />
      <div className="flex min-h-0 flex-1">
        {!simple && modulos.length > 1 && (
          <nav aria-label="Módulos" className="sticky top-[calc(4rem+var(--aviso))] hidden h-[calc(100dvh-4rem-var(--aviso))] w-56 shrink-0 space-y-1 overflow-y-auto bg-panel p-3 lg:block">{enlaces()}</nav>
        )}
        <main className={`min-w-0 flex-1 ${simple ? 'pb-24' : ''}`}>{children}</main>
      </div>
      {simple && modulos.length > 1 && (
        <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-linea bg-panel p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
          {modulos.map(({ id, nombre, Icono }) => (
            <button
              key={id} type="button" aria-current={id === actual ? 'page' : undefined} onClick={() => onIr(id)}
              className={`flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl text-lg font-bold ${id === actual ? 'bg-accion text-accion-tx' : 'text-tinta2'}`}
            >
              <Icono /> {nombre}
            </button>
          ))}
        </nav>
      )}
      {menu && <Modal titulo="Módulos" onCerrar={() => setMenu(false)} hoja><div className="space-y-1">{enlaces(() => setMenu(false))}</div></Modal>}
    </div>
  )
}

function Encabezado({ menu }: { menu?: () => void }) {
  const config = useStore((s) => s.config)
  const cuentas = useStore((s) => s.cuentas)
  const ahora = useAhora()
  const personas = ocupacion(cuentas)
  const pct = Math.min(100, (personas / Math.max(1, config.aforoMaximo)) * 100)
  const lleno = personas >= config.aforoMaximo
  const jornada = new Date(`${jornadaDe(ahora, config.horaCorte)}T12:00`)
  return (
    <header className="sticky top-(--aviso) z-20 flex h-16 items-center gap-2 border-b border-linea bg-panel px-3 sm:gap-4 sm:px-5">
      {menu && <BotonIcono titulo="Abrir módulos" onClick={menu} className="-ml-1 lg:hidden"><Menu /></BotonIcono>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm leading-tight font-bold sm:text-base sm:[font-stretch:112%]">{config.nombreLocal}</p>
        <p className="truncate text-xs text-tinta2 sm:text-sm">
          Jornada {jornada.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })}
        </p>
      </div>
      <EstadoNube />
      <Alertas />
      {config.canales.mesa && (
        <div className="w-15 shrink-0 sm:w-32" title="Personas sentadas ahora / aforo máximo">
          <p className={`cifra flex items-center gap-1 text-sm font-bold ${lleno ? 'text-peligro' : ''}`}>
            <Users size={16} /><span className="sr-only">Aforo</span> {personas}/{config.aforoMaximo}
          </p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-suave"><div className={`h-full rounded-full ${lleno ? 'bg-peligro' : 'bg-tinta2'}`} style={{ width: `${pct}%` }} /></div>
        </div>
      )}
      <SelectorPerfil />
    </header>
  )
}

function SelectorPerfil() {
  const usuario = useUsuario()!
  const { usuarios, perfiles, config, cambiarPerfilPrueba } = useStore()
  const [abierto, setAbierto] = useState(false)
  const [pidePin, setPidePin] = useState<string | null>(null)
  const [avisos, setAvisos] = useState(false)
  const [oscuro, alternarTema] = useTema()
  const perfil = (id: string) => perfiles.find((p) => p.id === id)?.nombre
  const cerrar = () => { setAbierto(false); setPidePin(null) }
  const destino = usuarios.find((u) => u.id === pidePin)

  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} aria-label="Cambiar de perfil" className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-suave px-2.5 text-left sm:max-w-56 sm:gap-2 sm:px-3">
        <span className="min-w-0">
          <span className="block truncate text-sm leading-tight font-bold">{usuario.nombre.split(' ')[0]} <span className="cifra text-tinta2">{usuario.id}</span></span>
          <span className="hidden truncate text-xs text-tinta2 sm:block">{perfil(usuario.perfilId)}</span>
        </span>
        <ChevronDown size={18} className="shrink-0" />
      </button>
      {avisos && <Modal titulo="Notificaciones de este equipo" onCerrar={() => setAvisos(false)} ancho="max-w-md"><AvisosEquipo /></Modal>}
      {abierto && (
        <Modal
          titulo={destino ? `PIN de ${destino.nombre}` : 'Cambiar de perfil'} onCerrar={cerrar} ancho="max-w-md"
          bajada={destino ? undefined : config.modoPruebas ? 'Modo de pruebas: cambia sin PIN. Se desactiva en Configuración.' : 'Cada persona entra con su PIN.'}
        >
          {destino ? (
            <PinPad onCompleto={async (pin) => { const e = await entrar(destino.id, pin); if (!e) cerrar(); return e }} />
          ) : (
            <>
              <ul className="space-y-1">
                {usuarios.filter((u) => u.activo).map((u) => (
                  <li key={u.id}>
                    <button
                      type="button" disabled={u.id === usuario.id}
                      onClick={() => config.modoPruebas ? resultado(cambiarPerfilPrueba(u.id), `Ahora eres ${u.nombre}`) && cerrar() : setPidePin(u.id)}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left ${u.id === usuario.id ? 'bg-accion text-accion-tx' : 'bg-suave'}`}
                    >
                      <span className="cifra w-9 font-bold">{u.id}</span>
                      <span><span className="block font-semibold">{u.nombre}</span><span className="block text-sm opacity-75">{perfil(u.perfilId)}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-linea pt-4">
                <Boton variante="borde" onClick={alternarTema} className="col-span-2">{oscuro ? <Sun size={20} /> : <Moon size={20} />} {oscuro ? 'Tema claro' : 'Tema oscuro'}</Boton>
                <Boton variante="borde" onClick={() => { cerrar(); setAvisos(true) }} className="col-span-2"><BellRing size={20} /> Notificaciones de este equipo</Boton>
                <Boton variante="borde" onClick={() => salir(false)}><Lock size={20} /> Bloquear</Boton>
                <Boton
                  variante="borde"
                  onClick={async () => { if (await confirmar({ titulo: '¿Terminar tu turno?', detalle: 'Las mesas abiertas siguen abiertas para el resto del equipo.', accion: 'Terminar turno' })) salir(true) }}
                >
                  <LogOut size={20} /> Terminar turno
                </Boton>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
