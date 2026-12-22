/**
 * Tutorial guiado do sistema web: o roteiro é montado pelo perfil do usuário na loja ativa
 * (só entram os tópicos das telas que o perfil abre). O app tem o mesmo tutorial, com as telas
 * dele (dealsys-mobile: src/lib/tutorial.ts).
 */
import { perfilPermite, rotuloDoPerfil, type Perfil, type Permissao } from './perfis'

export interface PassoTutorial {
  titulo: string
  texto: string
  /** Item do menu a iluminar (caminho da tela). "Próximo", ou o clique no item, abre a tela. */
  menu?: string
  /** Tela em que o passo acontece: o tutorial navega até ela. */
  rota?: string
  /** Seletor CSS do que iluminar na tela; sem ele, o cartão fica no centro. */
  alvo?: string
}

export interface TopicoTutorial {
  id: string
  titulo: string
  resumo: string
  permissao: Permissao
  passos: PassoTutorial[]
}

const TITULO_DA_TELA = 'main h1'
const CONTEUDO = '[data-tutorial="conteudo"]'

/** Tópicos na ordem do dia a dia: primeiro a operação, depois cadastro e empresa. */
export const TOPICOS: TopicoTutorial[] = [
  {
    id: 'painel',
    titulo: 'Painel',
    resumo: 'O resumo da loja ao abrir o sistema.',
    permissao: 'operacao',
    passos: [
      {
        menu: '/',
        titulo: 'Painel',
        texto: 'É a tela de entrada. Clique em Painel (ou em Próximo) para abrir.',
      },
      {
        rota: '/',
        alvo: CONTEUDO,
        titulo: 'Resumo da loja',
        texto:
          'Aqui você vê o movimento da oficina: veículos em atendimento, orçamentos e o que está parado. Use para decidir por onde começar o dia.',
      },
    ],
  },
  {
    id: 'agendamentos',
    titulo: 'Agendamentos',
    resumo: 'Da agenda do Dealernet até a O.S. aberta.',
    permissao: 'atendimento',
    passos: [
      {
        menu: '/agendamentos',
        titulo: 'Agendamentos',
        texto:
          'O atendimento começa aqui: a agenda vem do Dealernet. Clique em Agendamentos (ou em Próximo).',
      },
      {
        rota: '/agendamentos',
        alvo: '#data-agenda',
        titulo: 'Escolha o dia',
        texto:
          'A agenda abre no dia de hoje. Troque a data aqui ou use as setas ao lado para ver outros dias.',
      },
      {
        rota: '/agendamentos',
        alvo: CONTEUDO,
        titulo: 'Abra o atendimento',
        texto:
          'Clique no agendamento do cliente. Dentro dele você faz, em ordem: o checklist do veículo, o orçamento (kits, serviços e peças com preço do Dealernet), o envio para o cliente aprovar e assinar, e a abertura da O.S.',
      },
      {
        rota: '/agendamentos',
        alvo: TITULO_DA_TELA,
        titulo: 'O.S. finalizada',
        texto:
          'Quando a O.S. é encerrada e a nota sai no Dealernet, o atendimento aparece como "O.S. finalizada" e fica só para consulta.',
      },
    ],
  },
  {
    id: 'recepcao',
    titulo: 'Recepção',
    resumo: 'Checklist do veículo com fotos e avarias.',
    permissao: 'operacao',
    passos: [
      {
        menu: '/recepcao',
        titulo: 'Recepção',
        texto:
          'Para receber um veículo sem agendamento, use a Recepção. Clique nela (ou em Próximo).',
      },
      {
        rota: '/recepcao',
        alvo: CONTEUDO,
        titulo: 'Checklist do veículo',
        texto:
          'Digite a placa, confira os dados do cliente e siga as etapas: itens externos, internos e mecânicos, avarias marcadas no desenho do carro e fotos. No fim, o cliente assina.',
      },
    ],
  },
  {
    id: 'oficina',
    titulo: 'Oficina',
    resumo: 'O quadro das O.S., o apontamento e o encerramento.',
    permissao: 'operacao',
    passos: [
      {
        menu: '/oficina',
        titulo: 'Oficina',
        texto: 'O andamento dos serviços fica na Oficina. Clique nela (ou em Próximo).',
      },
      {
        rota: '/oficina',
        alvo: '[data-tutorial="oficina-quadro"]',
        titulo: 'Quadro da oficina',
        texto:
          'Cada cartão é uma O.S., do Dealsys e do Dealernet juntas. As colunas mostram a situação: em andamento, aguardando peças, pronto para orçamento e concluído.',
      },
      {
        rota: '/oficina',
        alvo: CONTEUDO,
        titulo: 'Apontamento e encerramento',
        texto:
          'Clique num cartão para abrir a O.S. Lá o mecânico inicia e para o tempo de cada serviço (a marcação vai ao Dealernet). Para encerrar o Tipo de O.S., a O.S. precisa estar assinada pelo cliente; depois o Dealernet emite a nota.',
      },
    ],
  },
  {
    id: 'orcamentos',
    titulo: 'Orçamentos',
    resumo: 'Envio, aprovação e assinatura do cliente.',
    permissao: 'atendimento',
    passos: [
      {
        menu: '/orcamentos',
        titulo: 'Orçamentos',
        texto: 'Para acompanhar o que foi orçado, clique em Orçamentos (ou em Próximo).',
      },
      {
        rota: '/orcamentos',
        alvo: CONTEUDO,
        titulo: 'Acompanhe as respostas',
        texto:
          'Aqui ficam os orçamentos com a situação de cada um: enviado, aprovado, recusado ou assinado. Dá para reenviar o link ao cliente e ver o que ele aprovou item a item.',
      },
    ],
  },
  {
    id: 'catalogo',
    titulo: 'Catálogo e cardápio',
    resumo: 'Modelos com foto, pacotes e kits com preço do Dealernet.',
    permissao: 'operacao',
    passos: [
      {
        menu: '/catalogo',
        titulo: 'Catálogo',
        texto: 'O cardápio de serviços fica no Catálogo. Clique nele (ou em Próximo).',
      },
      {
        rota: '/catalogo',
        alvo: '[data-tutorial="catalogo-cardapio"]',
        titulo: 'Cardápio por modelo',
        texto:
          'Esta aba mostra os modelos da marca da loja, dos últimos 2 anos, com foto. Clique num modelo para ver os pacotes e as versões, com o preço atual do Dealernet.',
      },
      {
        rota: '/catalogo',
        alvo: CONTEUDO,
        titulo: 'Pacotes e cadastro',
        texto:
          'Administrador e gerente montam os pacotes (Essencial, Recomendado, Completo) com kits do Dealernet e conferem a foto de cada modelo. As outras abas guardam serviços, peças e kits próprios da loja.',
      },
    ],
  },
  {
    id: 'clientes',
    titulo: 'Clientes',
    resumo: 'Clientes e veículos atendidos.',
    permissao: 'atendimento',
    passos: [
      {
        menu: '/clientes',
        titulo: 'Clientes',
        texto: 'No grupo Cadastro, clique em Clientes (ou em Próximo).',
      },
      {
        rota: '/clientes',
        alvo: CONTEUDO,
        titulo: 'Clientes e frota',
        texto:
          'Consulte os clientes e os veículos de cada um. Use a busca por nome, documento ou placa.',
      },
    ],
  },
  {
    id: 'relatorio',
    titulo: 'Relatório de vendas',
    resumo: 'O que foi vendido e o que foi perdido.',
    permissao: 'vendas',
    passos: [
      {
        menu: '/relatorio-vendas',
        titulo: 'Relatório de Vendas',
        texto: 'Para a gestão, clique em Relatório de Vendas (ou em Próximo).',
      },
      {
        rota: '/relatorio-vendas',
        alvo: CONTEUDO,
        titulo: 'Vendas e perdas',
        texto:
          'Veja por período o que os clientes aprovaram e o que recusaram, com o motivo. Serve para acompanhar a equipe e retomar o contato das vendas perdidas.',
      },
    ],
  },
  {
    id: 'cadastros',
    titulo: 'Códigos e checklist',
    resumo: 'De/Para com o Dealernet e o checklist da montadora.',
    permissao: 'cadastros',
    passos: [
      {
        menu: '/de-para',
        titulo: 'Códigos Dealernet (De/Para)',
        texto: 'No grupo Cadastro, clique em Códigos Dealernet (ou em Próximo).',
      },
      {
        rota: '/de-para',
        alvo: CONTEUDO,
        titulo: 'De/Para',
        texto:
          'Relacione os códigos do Dealernet com o Dealsys: tipos de O.S., kits e serviços. É daqui que o orçamento tira os kits sugeridos e o vídeo ou a foto de cada serviço.',
      },
      {
        menu: '/checklist-marca',
        titulo: 'Checklist por marca',
        texto: 'Agora clique em Checklist por marca (ou em Próximo).',
      },
      {
        rota: '/checklist-marca',
        alvo: CONTEUDO,
        titulo: 'Itens do checklist',
        texto:
          'Defina os itens que a montadora exige no checklist de recepção. Eles aparecem para o consultor e o técnico na hora de receber o veículo.',
      },
    ],
  },
  {
    id: 'empresas',
    titulo: 'Empresas',
    resumo: 'Dados das lojas do grupo.',
    permissao: 'usuarios',
    passos: [
      {
        menu: '/empresas',
        titulo: 'Empresas',
        texto: 'No grupo Cadastro, clique em Empresas (ou em Próximo).',
      },
      {
        rota: '/empresas',
        alvo: CONTEUDO,
        titulo: 'Lojas do grupo',
        texto:
          'Cadastre as lojas do grupo e os dados de cada uma, inclusive os modelos de documento do Dealernet. Os usuários de cada loja ficam na tela Usuários, logo abaixo no menu.',
      },
    ],
  },
  {
    id: 'usuarios',
    titulo: 'Usuários',
    resumo: 'Pessoas e perfis de acesso de cada loja.',
    permissao: 'usuarios',
    passos: [
      {
        menu: '/usuarios',
        titulo: 'Usuários',
        texto: 'No grupo Cadastro, clique em Usuários (ou em Próximo).',
      },
      {
        rota: '/usuarios',
        alvo: CONTEUDO,
        titulo: 'Usuários e perfis',
        texto:
          'Escolha a loja e dê acesso às pessoas pelo e-mail da conta, com o perfil certo: administrador, gerente, consultor ou técnico. O perfil decide o que cada pessoa vê, inclusive neste tutorial.',
      },
    ],
  },
  {
    id: 'integracao',
    titulo: 'Integração',
    resumo: 'Dealernet e os canais de envio ao cliente.',
    permissao: 'integracao',
    passos: [
      {
        menu: '/integracao',
        titulo: 'Integração › Dealernet',
        texto: 'Em Empresa › Integração, clique em Dealernet (ou em Próximo).',
      },
      {
        rota: '/integracao',
        alvo: CONTEUDO,
        titulo: 'Ligação com o Dealernet',
        texto:
          'Informe o endereço do webservice, o usuário e a senha do Dealernet, e ligue o que a loja usa. Os canais de envio ao cliente (e-mail, SMS e WhatsApp) ficam nos itens logo abaixo no menu.',
      },
    ],
  },
]

/** Tópicos que o perfil pode ver. */
export function topicosDoPerfil(perfil: Perfil | null): TopicoTutorial[] {
  return TOPICOS.filter((t) => perfilPermite(perfil, t.permissao))
}

/** Tutorial completo do perfil: boas-vindas, os tópicos do perfil e o encerramento. */
export function tutorialDoPerfil(perfil: Perfil | null): PassoTutorial[] {
  const topicos = topicosDoPerfil(perfil)
  if (!topicos.length) return []
  return [
    {
      titulo: 'Bem-vindo ao Dealsys Services',
      texto: `Este tutorial mostra o básico do que o seu perfil (${rotuloDoPerfil(perfil)}) usa: ${topicos
        .map((t) => t.titulo)
        .join(
          ', ',
        )}. Avance com Próximo, volte com Voltar e saia quando quiser com Sair (ou a tecla Esc).`,
    },
    {
      alvo: '[data-tutorial="perfil"]',
      titulo: 'Sua loja e seu perfil',
      texto:
        'Aqui aparecem a loja ativa e o seu perfil nela. O menu mostra só o que o seu perfil pode abrir. Quem tem mais de uma loja troca de loja no topo da tela.',
    },
    ...topicos.flatMap((t) => t.passos),
    {
      menu: '/tutorial',
      titulo: 'Pronto!',
      texto:
        'Você viu o básico. Para rever tudo ou só um assunto, volte quando quiser em Ajuda › Tutorial.',
    },
  ]
}
