import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrency } from '@/lib/formatters'
import { dealernetService } from '@/services/dealernet'
import type { ItemPacote } from '@/services/cardapio'

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err))

/**
 * Tipo de O.S. (preço dos kits), os kits escolhidos e a busca de kits no Dealernet (só
 * leitura). Usado no pacote (nível) e nos itens da montadora de cada revisão.
 */
export function KitsDoDealernet(p: {
  empresaId: string
  tipoOs: number
  onTipoOs: (t: number) => void
  itens: ItemPacote[]
  onItens: (itens: ItemPacote[]) => void
  titulo: string
  max?: number
  idBase: string
}) {
  const max = p.max ?? 30
  const { onTipoOs } = p
  const [tipos, setTipos] = useState<{ codigo: number; descricao: string }[]>([])
  const [termo, setTermo] = useState('')
  const [kits, setKits] = useState<{ codigo: number; descricao: string; valor: number }[]>([])
  const [buscando, setBuscando] = useState(false)

  useEffect(() => {
    void dealernetService.tiposOs(p.empresaId).then((r) => {
      if (!r.success) return
      setTipos(r.tipos)
      if (!p.tipoOs) onTipoOs(r.padrao || r.tipos[0]?.codigo || 0)
    })
    // Só ao abrir: o tipo escolhido depois é do usuário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.empresaId])

  const buscar = async () => {
    if (!p.tipoOs) return toast.error('Escolha o Tipo de O.S.')
    setBuscando(true)
    try {
      const r = await dealernetService.kitsDaLoja(
        {
          empresa_id: p.empresaId,
          tipo_os: p.tipoOs,
          cliente_codigo: 0,
          veiculo_codigo: 0,
          modelo_codigo: 0,
        },
        termo.trim(),
      )
      if (!r.success) throw new Error(r.mensagem || 'O Dealernet não respondeu.')
      setKits(
        r.kits.map((k) => ({
          codigo: k.codigo,
          descricao: k.descricao,
          valor: k.preco_fechado ? k.valor : k.valor_somado || k.valor,
        })),
      )
    } catch (err) {
      toast.error(msg(err))
    } finally {
      setBuscando(false)
    }
  }

  const total = p.itens.reduce((n, i) => n + i.valor, 0)
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`${p.idBase}-tipo`}>Tipo de O.S. (preço dos kits)</Label>
        <select
          id={`${p.idBase}-tipo`}
          value={p.tipoOs}
          onChange={(e) => onTipoOs(parseInt(e.target.value, 10) || 0)}
          className="w-full h-10 rounded-md border border-slate-200 px-3 text-sm bg-white"
        >
          {!tipos.length ? <option value={p.tipoOs}>Carregando…</option> : null}
          {tipos.map((t) => (
            <option key={t.codigo} value={t.codigo}>
              {t.descricao}
            </option>
          ))}
        </select>
      </div>

      <section className="space-y-2">
        <h3 className="font-bold text-[#1B2430]">
          {p.titulo} ({p.itens.length})
        </h3>
        {!p.itens.length ? <p className="text-sm text-slate-600">Nenhum kit ainda.</p> : null}
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {p.itens.map((i) => (
            <li key={i.codigo} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="flex-1">{i.descricao}</span>
              <span className="font-bold">{formatCurrency(i.valor)}</span>
              <Button
                variant="ghost"
                size="sm"
                className="text-red-700"
                onClick={() => p.onItens(p.itens.filter((x) => x.codigo !== i.codigo))}
              >
                Tirar
              </Button>
            </li>
          ))}
        </ul>
        <p className="text-right font-bold">Total: {formatCurrency(total)}</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-[#1B2430]">Adicionar kit do Dealernet</h3>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void buscar()
          }}
        >
          <Input
            placeholder="Descrição do kit (ao menos 4 letras) ou vazio para a lista"
            aria-label="Buscar kit do Dealernet"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
          />
          <Button type="submit" disabled={buscando || (!!termo.trim() && termo.trim().length < 4)}>
            {buscando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Buscar'}
          </Button>
        </form>
        {buscando ? (
          <p className="text-sm text-slate-600">
            Consultando o Dealernet (a lista completa pode levar alguns segundos)…
          </p>
        ) : null}
        <ul className="max-h-64 overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200">
          {kits.map((k) => {
            const ja = p.itens.some((i) => i.codigo === k.codigo)
            return (
              <li key={k.codigo} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex-1">{k.descricao}</span>
                <span className="font-bold">{formatCurrency(k.valor)}</span>
                <Button
                  size="sm"
                  variant={ja ? 'outline' : 'default'}
                  disabled={ja || p.itens.length >= max}
                  onClick={() =>
                    p.onItens([
                      ...p.itens,
                      { tipo: 'kit', codigo: k.codigo, descricao: k.descricao, valor: k.valor },
                    ])
                  }
                >
                  {ja ? 'Incluído' : 'Incluir'}
                </Button>
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}
