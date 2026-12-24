import { totalCuenta } from '../../domain/cuenta'
import { abierta, estadoMesa, grupoDe, nombreGrupo, reservaActiva, type EstadoMesa } from '../../domain/mesas'
import { minutosDesde } from '../../domain/tiempo'
import type { Cuenta, Mesa, Reserva } from '../../domain/types'
import { useStore } from '../../store'
import { useAhora } from '../../ui/hooks'

export interface MesaViva {
  mesa: Mesa
  grupo: Mesa[]
  nombre: string
  capacidad: number
  estado: EstadoMesa
  cuenta?: Cuenta
  reserva?: Reserva
  total: number
  /** Minutos desde el último pedido. */
  sinPedir: number
  alerta: boolean
  listos: number
  /** Más de una si dos equipos la abrieron sin internet. */
  abiertas: Cuenta[]
}

export function useSalon(): MesaViva[] {
  const mesas = useStore((s) => s.mesas)
  const cuentas = useStore((s) => s.cuentas)
  const comandas = useStore((s) => s.comandas)
  const reservas = useStore((s) => s.reservas)
  const config = useStore((s) => s.config)
  const ahora = useAhora()
  return mesas.filter((m) => !m.unidaA).map((mesa) => {
    const grupo = grupoDe(mesa, mesas)
    const abiertas = cuentas.filter((c) => c.mesaId === mesa.id && abierta(c))
    const cuenta: Cuenta | undefined = abiertas[0]
    const reserva = reservaActiva(grupo.map((m) => m.id), reservas, config, ahora)
    const estado = estadoMesa(cuenta, reserva)
    const sinPedir = cuenta ? minutosDesde(cuenta.ultimoPedidoEn ?? cuenta.abiertaEn, ahora) : 0
    return {
      mesa, grupo, nombre: nombreGrupo(grupo), capacidad: grupo.reduce((a, m) => a + m.capacidad, 0), estado, cuenta, reserva,
      abiertas, total: abiertas.reduce((a, c) => a + totalCuenta(c), 0), sinPedir, alerta: estado === 'ocupada' && sinPedir >= config.minutosAlerta,
      listos: cuenta ? comandas.filter((k) => k.cuentaId === cuenta.id).flatMap((k) => k.items).filter((i) => i.estado === 'listo').length : 0,
    }
  })
}

export const ESTILO_ESTADO: Record<EstadoMesa, { nombre: string; clase: string }> = {
  libre: { nombre: 'Libre', clase: 'bg-libre text-libre-tx border-2 border-libre-borde' },
  ocupada: { nombre: 'Ocupada', clase: 'bg-ocupada text-ocupada-tx border-2 border-ocupada' },
  cuenta: { nombre: 'Pide la cuenta', clase: 'bg-cuenta text-cuenta-tx border-2 border-cuenta' },
  reservada: { nombre: 'Reservada', clase: 'bg-reservada text-reservada-tx border-2 border-reservada' },
}
