/** Placa antiga (ABC1234) ganha o hífen; Mercosul (ABC1D23) fica como na placa. */
export function textoDaPlaca(placa?: string | null) {
  const p = String(placa || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
  return /^[A-Z]{3}\d{4}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p
}

/**
 * Placa no formato Mercosul (faixa azul "BRASIL" e letras pretas), reconhecida de relance nas
 * listas. Mesmo desenho do app (dealsys-mobile: src/components/Placa.tsx).
 */
export function Placa({ placa, className = '' }: { placa?: string | null; className?: string }) {
  const texto = textoDaPlaca(placa)
  if (!texto) return <span className="text-xs font-bold text-slate-600">SEM PLACA</span>
  return (
    <span
      className={`inline-flex flex-col min-w-[5.5rem] overflow-hidden rounded-md border-[1.5px] border-slate-900 bg-white align-middle ${className}`}
      role="img"
      aria-label={`Placa ${texto}`}
    >
      <span
        aria-hidden
        className="bg-blue-800 text-white text-[8px] leading-[10px] font-extrabold tracking-widest text-center"
      >
        BRASIL
      </span>
      <span
        aria-hidden
        className="px-2 text-sm font-extrabold tracking-wider text-slate-900 text-center"
      >
        {texto}
      </span>
    </span>
  )
}
