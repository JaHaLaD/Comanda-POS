import { useState } from 'react'
import { cobrables, totalCuenta, totalLinea } from '../../domain/cuenta'
import type { Cuenta } from '../../domain/types'
import { clp } from '../../lib/formato'
import { useStore } from '../../store'
import type { Descuento } from '../../store/cuentas'
import { pedirAutorizacion } from '../../ui/autorizacion'
import { resultado } from '../../ui/avisos'
import { Boton, Campo, CampoNumero, Lista, Modal, Segmentos } from '../../ui/kit'

export function DescuentoModal({ cuenta, titulo, onCerrar }: { cuenta: Cuenta; titulo: string; onCerrar: () => void }) {
  const aplicar = useStore((s) => s.aplicarDescuento)
  const [tipo, setTipo] = useState<Descuento['tipo']>('porcentaje')
  const [valor, setValor] = useState(10)
  const [lineaId, setLinea] = useState('')
  const [motivo, setMotivo] = useState('')
  const linea = cuenta.lineas.find((l) => l.id === lineaId)
  const base = linea ? totalLinea(linea) : totalCuenta(cuenta)
  const monto = tipo === 'cortesia' ? base : tipo === 'monto' ? valor : Math.round((base * valor) / 100)
  const valido = motivo.trim() && monto > 0 && monto <= base
  const seguir = async () => {
    const id = await pedirAutorizacion({ permiso: 'aut_descuento', detalle: `${tipo === 'cortesia' ? 'Cortesía' : 'Descuento'} · ${linea?.nombre ?? 'toda la cuenta'} · ${titulo} · ${motivo.trim()}`, monto })
    if (id && resultado(aplicar(cuenta.id, { tipo, valor, motivo: motivo.trim(), lineaId: lineaId || undefined }, id), 'Descuento aplicado')) onCerrar()
  }
  return (
    <Modal titulo="Descuento o cortesía" bajada="Se aplica a lo pedido hasta ahora y necesita autorización." onCerrar={onCerrar} pie={<Boton tam="lg" className="w-full" disabled={!valido} onClick={seguir}>{monto > base ? 'Supera el total' : `Pedir autorización · −${clp(monto)}`}</Boton>}>
      <div className="space-y-4">
        <Segmentos etiqueta="Tipo" valor={tipo} onCambio={(t) => { setTipo(t); setValor(t === 'porcentaje' ? 10 : 0) }} opciones={[{ id: 'porcentaje', nombre: 'Porcentaje' }, { id: 'monto', nombre: 'Monto' }, { id: 'cortesia', nombre: 'Cortesía' }]} />
        <Lista etiqueta="¿Sobre qué?" value={lineaId} onChange={(e) => setLinea(e.target.value)}>
          <option value="">Toda la cuenta ({clp(totalCuenta(cuenta))})</option>
          {cobrables(cuenta).filter((l) => totalLinea(l) > 0).map((l) => <option key={l.id} value={l.id}>{l.cantidad} × {l.nombre} ({clp(totalLinea(l))})</option>)}
        </Lista>
        {tipo !== 'cortesia' && <CampoNumero etiqueta={tipo === 'porcentaje' ? 'Porcentaje' : 'Monto a descontar'} valor={valor} onValor={(n) => setValor(tipo === 'porcentaje' ? Math.min(100, n) : n)} />}
        <Campo etiqueta="Motivo" value={motivo} maxLength={80} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. demora en la cocina" />
      </div>
    </Modal>
  )
}

export function ConsumoPersonal({ cuenta, titulo, onCerrar }: { cuenta: Cuenta; titulo: string; onCerrar: () => void }) {
  const { usuarios, consumoPersonal } = useStore()
  const [quien, setQuien] = useState('')
  const u = usuarios.find((x) => x.id === quien)
  const seguir = async () => {
    const id = await pedirAutorizacion({ permiso: 'aut_consumo_personal', detalle: `Consumo de ${u!.nombre} ${u!.id} · ${titulo}`, monto: totalCuenta(cuenta) })
    if (id && resultado(consumoPersonal(cuenta.id, quien, id), 'Registrado como consumo de personal')) onCerrar()
  }
  return (
    <Modal titulo="Consumo de personal" bajada={`La cuenta de ${clp(totalCuenta(cuenta))} pasa a $0 en caja. El stock se descuenta igual.`} onCerrar={onCerrar} ancho="max-w-md" pie={<Boton tam="lg" className="w-full" disabled={!quien} onClick={seguir}>Pedir autorización</Boton>}>
      <Lista etiqueta="¿Quién consumió?" value={quien} onChange={(e) => setQuien(e.target.value)}>
        <option value="">Elige a la persona</option>
        {usuarios.filter((x) => x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre} {x.id}</option>)}
      </Lista>
    </Modal>
  )
}
