import { rmSync } from 'node:fs'
import { abrirLocal, type Equipo, type Falla, type Local } from './nucleo'

/**
 * Modo práctica: una copia del local en otro archivo, con su propia identidad. Mientras dura, todos los equipos trabajan
 * en la copia y el local de verdad no recibe nada. Al terminar, la copia se borra.
 */

/** Por si alguien la deja abierta: al día siguiente se trabaja de verdad. */
const MAXIMO_MS = 24 * 3600_000

export type Practica = ReturnType<typeof abrirPractica>
export function abrirPractica(real: Local, archivo: string) {
  let copia: Local | undefined
  let iniciando = false
  const borrar = () => { for (const x of ['', '-wal', '-shm', '-journal']) rmSync(archivo + x, { force: true }) }
  const soltar = () => {
    // Primero deja de estar en práctica: si algo falla después, el local ya trabaja de verdad.
    real.practicaDesde(null)
    const c = copia
    copia = undefined
    c?.cerrar()
    borrar()
  }

  if (real.practicaDesde()) {
    try {
      copia = abrirLocal(archivo)
      if (!copia.estado().listo) throw new Error('La copia está vacía.')
    } catch (e) {
      console.error(new Date().toISOString(), 'Práctica:', e)
      soltar()
    }
  } else borrar()

  return {
    /** Con qué datos trabajan los equipos en este momento. */
    actual: (): Local => copia ?? real,
    activa: () => !!copia,
    async iniciar(equipo: Equipo, p: Record<string, any>): Promise<{ ok: true } | Falla> {
      if (copia || iniciando) return { error: 'El modo práctica ya está encendido.' }
      const revisar = () => real.comoAdmin(equipo, p.p_token, (): { ok: true } | Falla => {
        const { cuentas, cajas } = real.enCurso()
        return cuentas || cajas
          ? { error: `Primero cierra ${[cuentas && (cuentas === 1 ? 'la cuenta abierta' : `las ${cuentas} cuentas abiertas`), cajas && 'la caja'].filter(Boolean).join(' y ')}: la práctica no puede empezar en medio de un servicio.` }
          : { ok: true }
      })
      const r = revisar()
      if ('error' in r) return r
      iniciando = true
      try {
        borrar()
        await real.copiarParaPractica(archivo)
        // Mientras se copiaba, alguien pudo abrir una mesa.
        const otra = revisar()
        if ('error' in otra) { borrar(); return otra }
        copia = abrirLocal(archivo)
        real.practicaDesde(Date.now())
        real.comoAdmin(equipo, p.p_token, (yo) => { real.anotar('practica_iniciada', equipo.id, yo); return { ok: true } })
        return { ok: true }
      } catch (e) {
        console.error(new Date().toISOString(), 'Práctica:', e)
        soltar()
        return { error: 'No se pudo preparar la práctica. Revisa que el PC tenga espacio libre.' }
      } finally { iniciando = false }
    },
    terminar(equipo: Equipo, p: Record<string, any>): { ok: true } | Falla {
      if (!copia) return { error: 'El modo práctica ya estaba apagado.' }
      const r = copia.comoAdmin(equipo, p.p_token, (yo) => ({ yo }))
      if ('error' in r) return r
      soltar()
      real.anotar('practica_terminada', equipo.id, r.yo)
      return { ok: true }
    },
    /** Devuelve true si la terminó por tiempo. */
    revisar(): boolean {
      const desde = real.practicaDesde()
      if (!copia || !desde || Date.now() - desde < MAXIMO_MS) return false
      soltar()
      real.anotar('practica_terminada', null)
      return true
    },
    /** Un equipo recién autorizado también existe en la copia. */
    sumar: (equipo: Equipo) => copia?.sumarEquipo(equipo),
    cerrar: () => copia?.cerrar(),
  }
}
