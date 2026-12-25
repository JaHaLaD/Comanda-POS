import type { Dia } from '../domain/types'
import type { Fallo, Get, Set } from './base'

export const sliceDias = (set: Set, get: Get) => ({
  guardarDia(x: Omit<Dia, 'usuarioId'>): Fallo {
    if (x.temperatura !== undefined && !(x.temperatura >= -30 && x.temperatura <= 55)) return 'Revisa la temperatura.'
    const nuevo: Dia = { id: x.id, eventos: x.eventos.map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 8), usuarioId: get().usuarioId!, ...(x.clima && { clima: x.clima }), ...(x.temperatura !== undefined && { temperatura: x.temperatura }), ...(x.feriado !== undefined && { feriado: x.feriado }) }
    set((s) => {
      const i = s.dias.findIndex((d) => d.id === x.id)
      const { usuarioId: _, ...antes } = s.dias[i] ?? {}
      const { usuarioId: _u, ...ahora } = nuevo
      if (i < 0) { if (Object.keys(ahora).length > 2 || ahora.eventos.length) s.dias.push(nuevo) }
      else if (JSON.stringify(Object.entries(antes).sort()) !== JSON.stringify(Object.entries(ahora).sort())) s.dias[i] = nuevo
    })
  },
})
