import { encode } from 'uqr'

export function Qr({ texto, nombre, className = 'mx-auto my-3 w-48 rounded-xl bg-white' }: { texto: string; nombre: string; className?: string }) {
  const { data, size } = encode(texto, { border: 2, ecc: 'M' })
  const d = data.flatMap((fila, y) => fila.map((v, x) => (v ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={nombre} shapeRendering="crispEdges" className={className}><path d={d} fill="#000" /></svg>
}
