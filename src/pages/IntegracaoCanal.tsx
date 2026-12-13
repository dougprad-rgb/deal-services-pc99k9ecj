/**
 * Integração > E-mail, SMS e WhatsApp: os canais pelos quais o Dealsys envia orçamentos e
 * links ao cliente, com os dados da empresa ativa. Senha e token nunca voltam do servidor:
 * a tela só sabe se estão definidos (em branco = mantém o atual).
 */
import { useEffect, useState } from 'react'
import { Loader2, Mail, MessageCircle, MessageSquare, Save, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { canaisService, type Canal, type CanaisEnvio, type SalvarCanais } from '@/services/canais'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const TITULOS: Record<Canal, { titulo: string; descricao: string; icone: typeof Mail }> = {
  email: {
    titulo: 'E-mail (SMTP)',
    descricao: 'Servidor de e-mail da empresa para enviar orçamentos ao cliente.',
    icone: Mail,
  },
  sms: {
    titulo: 'SMS',
    descricao: 'Provedor de SMS da empresa para avisar o cliente do orçamento.',
    icone: MessageSquare,
  },
  whatsapp: {
    titulo: 'WhatsApp',
    descricao:
      'Número da empresa na API oficial do WhatsApp (Meta). Sem ele, o sistema abre o WhatsApp do consultor com a mensagem pronta.',
    icone: MessageCircle,
  },
}

const ORIGEM: Record<string, { rotulo: string; classe: string }> = {
  empresa: {
    rotulo: 'Usando a configuração da empresa',
    classe: 'bg-emerald-100 text-emerald-800',
  },
  servidor: {
    rotulo: 'Usando a configuração padrão do servidor',
    classe: 'bg-blue-100 text-blue-800',
  },
  '': { rotulo: 'Não configurado', classe: 'bg-amber-100 text-amber-900' },
}

/** Campo de senha/token: em branco mantém o atual; "Remover" apaga no próximo salvar. */
function CampoSegredo({
  id,
  rotulo,
  definido,
  valor,
  remover,
  onValor,
  onRemover,
}: {
  id: string
  rotulo: string
  definido: boolean
  valor: string
  remover: boolean
  onValor: (v: string) => void
  onRemover: (v: boolean) => void
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="new-password"
          value={valor}
          disabled={remover}
          onChange={(e) => onValor(e.target.value)}
          placeholder={
            remover
              ? 'Será removido ao salvar'
              : definido
                ? 'Definido — deixe em branco para manter'
                : 'Não definido'
          }
        />
        {definido && (
          <Button
            type="button"
            variant="outline"
            onClick={() => onRemover(!remover)}
            aria-pressed={remover}
          >
            <Trash2 className="w-4 h-4 mr-1" />
            {remover ? 'Manter' : 'Remover'}
          </Button>
        )}
      </div>
    </div>
  )
}

export default function IntegracaoCanal({ canal }: { canal: Canal }) {
  const { empresaAtiva } = useAuth()
  const empresaId = empresaAtiva?.id || ''
  const info = TITULOS[canal]
  const Icone = info.icone

  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [testando, setTestando] = useState(false)
  const [atual, setAtual] = useState<CanaisEnvio | null>(null)
  const [form, setForm] = useState<SalvarCanais>({})
  const [segredo, setSegredo] = useState('')
  const [removerSegredo, setRemoverSegredo] = useState(false)
  const [destino, setDestino] = useState('')
  const [erro, setErro] = useState('')

  const campoSegredo =
    canal === 'email' ? 'smtp_senha' : canal === 'sms' ? 'sms_api_token' : 'whatsapp_token'
  const chaveAtivo =
    canal === 'email' ? 'email_ativo' : canal === 'sms' ? 'sms_ativo' : 'whatsapp_ativo'

  useEffect(() => {
    if (!empresaId) return
    let cancelado = false
    setCarregando(true)
    setErro('')
    setSegredo('')
    setRemoverSegredo(false)
    canaisService
      .obter(empresaId)
      .then((r) => {
        if (cancelado) return
        if (!r.success || !r.canais) {
          setErro(r.mensagem || 'Não foi possível carregar a configuração.')
          return
        }
        setAtual(r.canais)
        setForm(r.canais)
      })
      .catch(() => !cancelado && setErro('Não foi possível carregar a configuração.'))
      .finally(() => !cancelado && setCarregando(false))
    return () => {
      cancelado = true
    }
  }, [empresaId, canal])

  const definir = <K extends keyof SalvarCanais>(k: K, v: SalvarCanais[K]) =>
    setForm((f) => ({ ...f, [k]: v }))

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresaId) return
    // Só os campos deste canal (os dos outros canais ficam como estão).
    const campos: Record<Canal, (keyof SalvarCanais)[]> = {
      email: [
        'email_ativo',
        'smtp_host',
        'smtp_porta',
        'smtp_usuario',
        'smtp_tls',
        'smtp_auth',
        'remetente_email',
        'remetente_nome',
      ],
      sms: ['sms_ativo', 'sms_api_url'],
      whatsapp: ['whatsapp_ativo', 'whatsapp_phone_number_id'],
    }
    const dados: SalvarCanais = {}
    for (const k of campos[canal]) (dados as Record<string, unknown>)[k] = form[k]
    if (removerSegredo) (dados as Record<string, unknown>)['limpar_' + campoSegredo] = true
    else if (segredo.trim()) (dados as Record<string, unknown>)[campoSegredo] = segredo.trim()
    setSalvando(true)
    try {
      const r = await canaisService.salvar(empresaId, dados)
      if (!r.success || !r.canais) {
        toast.error(r.mensagem || 'Não foi possível salvar.')
        return
      }
      setAtual(r.canais)
      setForm(r.canais)
      setSegredo('')
      setRemoverSegredo(false)
      toast.success('Configuração salva.')
    } catch {
      toast.error('Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  const testar = async () => {
    if (!empresaId || !destino.trim()) {
      toast.error(canal === 'email' ? 'Informe o e-mail de destino.' : 'Informe o celular com DDD.')
      return
    }
    setTestando(true)
    try {
      const r = await canaisService.testar(empresaId, canal, destino.trim())
      if (r.success) toast.success(r.mensagem)
      else toast.error(r.mensagem || 'O teste falhou.')
    } catch {
      toast.error('O teste falhou.')
    } finally {
      setTestando(false)
    }
  }

  const origem = ORIGEM[atual?.origem?.[canal] ?? '']
  const definido = !!atual?.[`${campoSegredo}_definido` as keyof CanaisEnvio]

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-start gap-2.5">
        <div className="w-10 h-10 shrink-0 rounded-xl bg-[#2563EB]/10 border border-[#2563EB]/20 flex items-center justify-center text-[#2563EB]">
          <Icone className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Integração</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{info.titulo}</h1>
          <p className="text-sm text-slate-600">
            {info.descricao} Empresa: <strong>{empresaAtiva?.nome || '—'}</strong>
          </p>
        </div>
      </div>

      {carregando ? (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando...
        </div>
      ) : erro ? (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      ) : (
        <>
          <form onSubmit={salvar}>
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900">Configuração</CardTitle>
                  <CardDescription>
                    Desligado, o envio usa a configuração padrão do servidor, quando houver.
                  </CardDescription>
                </div>
                <Badge className={`${origem.classe} border-transparent shadow-none`}>
                  {origem.rotulo}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3">
                  <Label htmlFor="ativo" className="cursor-pointer">
                    Usar a configuração da empresa
                  </Label>
                  <Switch
                    id="ativo"
                    checked={!!form[chaveAtivo]}
                    onCheckedChange={(v) => definir(chaveAtivo, v)}
                  />
                </div>

                {canal === 'email' && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                      <div className="space-y-1.5">
                        <Label htmlFor="smtp_host">Servidor SMTP</Label>
                        <Input
                          id="smtp_host"
                          value={form.smtp_host || ''}
                          onChange={(e) => definir('smtp_host', e.target.value)}
                          placeholder="Ex.: smtp.gmail.com"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="smtp_porta">Porta</Label>
                        <Input
                          id="smtp_porta"
                          inputMode="numeric"
                          value={form.smtp_porta ? String(form.smtp_porta) : ''}
                          onChange={(e) =>
                            definir('smtp_porta', Number(e.target.value.replace(/\D/g, '')) || 0)
                          }
                          placeholder="587"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="smtp_usuario">Usuário</Label>
                        <Input
                          id="smtp_usuario"
                          autoComplete="off"
                          value={form.smtp_usuario || ''}
                          onChange={(e) => definir('smtp_usuario', e.target.value)}
                          placeholder="Ex.: oficina@suaempresa.com.br"
                        />
                      </div>
                      <CampoSegredo
                        id="smtp_senha"
                        rotulo="Senha"
                        definido={definido}
                        valor={segredo}
                        remover={removerSegredo}
                        onValor={setSegredo}
                        onRemover={setRemoverSegredo}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="smtp_auth">Autenticação</Label>
                        <Select
                          value={form.smtp_auth || 'PLAIN'}
                          onValueChange={(v) => definir('smtp_auth', v as 'PLAIN' | 'LOGIN')}
                        >
                          <SelectTrigger id="smtp_auth">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="PLAIN">PLAIN (padrão)</SelectItem>
                            <SelectItem value="LOGIN">LOGIN (ex.: Microsoft 365)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3 self-end">
                        <Label htmlFor="smtp_tls" className="cursor-pointer">
                          TLS direto (porta 465)
                        </Label>
                        <Switch
                          id="smtp_tls"
                          checked={!!form.smtp_tls}
                          onCheckedChange={(v) => definir('smtp_tls', v)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="remetente_email">E-mail do remetente</Label>
                        <Input
                          id="remetente_email"
                          type="email"
                          value={form.remetente_email || ''}
                          onChange={(e) => definir('remetente_email', e.target.value)}
                          placeholder="Ex.: orcamentos@suaempresa.com.br"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="remetente_nome">Nome do remetente</Label>
                        <Input
                          id="remetente_nome"
                          value={form.remetente_nome || ''}
                          onChange={(e) => definir('remetente_nome', e.target.value)}
                          placeholder={`Ex.: ${empresaAtiva?.nome || 'nome da empresa'}`}
                        />
                      </div>
                    </div>
                  </>
                )}

                {canal === 'sms' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="sms_api_url">Endereço da API do provedor (https)</Label>
                      <Input
                        id="sms_api_url"
                        type="url"
                        value={form.sms_api_url || ''}
                        onChange={(e) => definir('sms_api_url', e.target.value)}
                        placeholder="Ex.: https://api.seuprovedor.com.br/sms"
                      />
                      <p className="text-xs text-slate-600">
                        O sistema envia um POST em JSON com <code>to</code> (celular com 55 e DDD) e{' '}
                        <code>message</code>, e o token no cabeçalho{' '}
                        <code>Authorization: Bearer</code>.
                      </p>
                    </div>
                    <CampoSegredo
                      id="sms_api_token"
                      rotulo="Token da API"
                      definido={definido}
                      valor={segredo}
                      remover={removerSegredo}
                      onValor={setSegredo}
                      onRemover={setRemoverSegredo}
                    />
                  </>
                )}

                {canal === 'whatsapp' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="whatsapp_phone_number_id">ID do número de telefone</Label>
                      <Input
                        id="whatsapp_phone_number_id"
                        inputMode="numeric"
                        value={form.whatsapp_phone_number_id || ''}
                        onChange={(e) =>
                          definir('whatsapp_phone_number_id', e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="Meta for Developers > WhatsApp > Configuração da API"
                      />
                    </div>
                    <CampoSegredo
                      id="whatsapp_token"
                      rotulo="Token de acesso (permanente)"
                      definido={definido}
                      valor={segredo}
                      remover={removerSegredo}
                      onValor={setSegredo}
                      onRemover={setRemoverSegredo}
                    />
                    <p className="text-xs text-slate-600">
                      Use o token permanente de um usuário do sistema do Gerenciador de Negócios.
                      Fora da janela de 24 horas, a Meta só entrega mensagens de modelos aprovados.
                    </p>
                  </>
                )}

                <div className="flex justify-end">
                  <Button type="submit" disabled={salvando}>
                    {salvando ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Salvar
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">Testar envio</CardTitle>
              <CardDescription>
                Envia uma mensagem de teste com a configuração salva (salve antes de testar).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="destino">
                    {canal === 'email' ? 'E-mail de destino' : 'Celular de destino (com DDD)'}
                  </Label>
                  <Input
                    id="destino"
                    type={canal === 'email' ? 'email' : 'tel'}
                    value={destino}
                    onChange={(e) => setDestino(e.target.value)}
                    placeholder={
                      canal === 'email' ? 'Ex.: voce@suaempresa.com.br' : 'Ex.: (16) 99999-0000'
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="sm:self-end"
                  onClick={() => void testar()}
                  disabled={testando}
                >
                  {testando ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4 mr-2" />
                  )}
                  Enviar teste
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
