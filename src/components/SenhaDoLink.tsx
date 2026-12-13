/**
 * Senha dos links enviados ao cliente (aprovação do orçamento e assinatura): 6 primeiros
 * dígitos do CPF/CNPJ ou, sem documento no cadastro, 4 últimos do celular. O servidor confere
 * e bloqueia o link por 30 minutos depois de 5 erros.
 */
import { useEffect, useState } from 'react'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'

/** Resposta do servidor quando o link pede senha (401) ou está bloqueado (429). */
export interface PedidoDeSenha {
  exige_senha: true
  senha_tipo: 'documento' | 'celular'
  mensagem: string
  bloqueado?: boolean
  senha_errada?: boolean
}

/** Erro do pb.send que pede senha, ou null. */
export function pedidoDeSenha(err: unknown): PedidoDeSenha | null {
  const r = (err as { response?: Partial<PedidoDeSenha> })?.response
  return r?.exige_senha ? (r as PedidoDeSenha) : null
}

export default function SenhaDoLink({
  pedido,
  enviando,
  onEnviar,
}: {
  pedido: PedidoDeSenha
  enviando: boolean
  onEnviar: (senha: string) => void
}) {
  const [senha, setSenha] = useState('')
  // Resposta nova do servidor (senha errada, bloqueio): o campo volta vazio para redigitar.
  useEffect(() => setSenha(''), [pedido])
  const tamanho = pedido.senha_tipo === 'celular' ? 4 : 6
  const titulo =
    pedido.senha_tipo === 'celular'
      ? 'Digite os 4 últimos dígitos do seu celular'
      : 'Digite os 6 primeiros dígitos do seu CPF ou CNPJ'

  return (
    <form
      className="mx-auto max-w-sm w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 text-center"
      onSubmit={(ev) => {
        ev.preventDefault()
        if (senha.length === tamanho) onEnviar(senha)
      }}
    >
      <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 text-[#2563EB] flex items-center justify-center">
        <Lock className="w-6 h-6" aria-hidden />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-bold text-slate-900">Documento protegido</h1>
        <p className="text-sm text-slate-600" id="senha-dica">
          {titulo}
        </p>
      </div>
      <div className="flex justify-center">
        <InputOTP
          maxLength={tamanho}
          pattern={REGEXP_ONLY_DIGITS}
          value={senha}
          onChange={setSenha}
          disabled={pedido.bloqueado || enviando}
          aria-label="Senha do link"
          aria-describedby="senha-dica senha-aviso"
          inputMode="numeric"
          autoFocus
        >
          <InputOTPGroup>
            {Array.from({ length: tamanho }, (_, i) => (
              <InputOTPSlot key={i} index={i} className="w-11 h-12 text-lg" />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>
      {(pedido.senha_errada || pedido.bloqueado) && (
        <p id="senha-aviso" role="alert" className="text-sm font-semibold text-rose-700">
          {pedido.mensagem}
        </p>
      )}
      <Button
        type="submit"
        className="w-full bg-[#2563EB] hover:bg-[#1d4ed8] text-white"
        disabled={senha.length !== tamanho || enviando || pedido.bloqueado}
      >
        {enviando ? 'Conferindo...' : 'Abrir'}
      </Button>
      <p className="text-xs text-slate-500">
        A senha protege seus dados. Se não conseguir abrir, fale com a loja.
      </p>
    </form>
  )
}
