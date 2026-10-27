/**
 * Senha dos links enviados ao cliente (aprovação do orçamento e assinatura de documentos).
 *
 *  - CPF/CNPJ no cadastro: os 6 primeiros dígitos;
 *  - sem documento: os 4 últimos dígitos do celular;
 *  - sem nenhum dos dois: o link só abre para a equipe da loja (login).
 * Quem está logado com acesso à loja não precisa de senha (assinatura presencial).
 * 5 senhas erradas bloqueiam o link por 30 minutos.
 */
const TENTATIVAS = 5
const BLOQUEIO_MIN = 30

const digitos = (v) => String(v || '').replace(/\D/g, '')

/** { tipo: 'documento' | 'celular', valor } ou null quando não há como proteger. */
function senhaEsperada(documento, telefone) {
  const doc = digitos(documento)
  if (doc.length >= 11) return { tipo: 'documento', valor: doc.slice(0, 6) }
  const fone = digitos(telefone)
  if (fone.length >= 8) return { tipo: 'celular', valor: fone.slice(-4) }
  return null
}

/** Texto para o cliente (mensagem do link e tela de senha). */
function dica(tipo) {
  return tipo === 'celular'
    ? 'os 4 últimos dígitos do seu celular'
    : 'os 6 primeiros dígitos do seu CPF ou CNPJ'
}

/**
 * Confere a senha do pedido; grava tentativas e bloqueio no próprio registro.
 * Devolve null quando liberado, ou { status, corpo } para responder ao cliente.
 */
function conferir(e, rec, esperada) {
  const acesso = require(`${__hooks}/lib/acesso.js`)
  if (e.auth && acesso.temAcesso(e.auth, rec.getString('empresa_id'))) return null
  if (!esperada) {
    return {
      status: 403,
      corpo: { mensagem: 'Este documento só pode ser aberto na loja. Fale com o seu consultor.' },
    }
  }

  const bloqueio = rec.getDateTime('senha_bloqueio')
  if (!bloqueio.isZero() && bloqueio.unix() * 1000 > Date.now()) {
    const ate = new Date(bloqueio.unix() * 1000)
    return {
      status: 429,
      corpo: {
        exige_senha: true,
        senha_tipo: esperada.tipo,
        bloqueado: true,
        mensagem:
          'Muitas tentativas com a senha errada. Tente de novo em ' +
          Math.max(1, Math.ceil((ate.getTime() - Date.now()) / 60000)) +
          ' minuto(s).',
      },
    }
  }

  const info = e.requestInfo()
  const senha = digitos((info.body || {}).senha || info.query.senha)
  if (!senha) {
    return {
      status: 401,
      corpo: {
        exige_senha: true,
        senha_tipo: esperada.tipo,
        mensagem: 'Para abrir, informe ' + dica(esperada.tipo) + '.',
      },
    }
  }

  if (!$security.equal(senha, esperada.valor)) {
    const erros = rec.getInt('senha_tentativas') + 1
    if (erros >= TENTATIVAS) {
      rec.set('senha_tentativas', 0)
      rec.set('senha_bloqueio', new Date(Date.now() + BLOQUEIO_MIN * 60000).toISOString())
    } else {
      rec.set('senha_tentativas', erros)
    }
    $app.save(rec)
    const restantes = erros >= TENTATIVAS ? 0 : TENTATIVAS - erros
    return {
      status: restantes ? 401 : 429,
      corpo: {
        exige_senha: true,
        senha_tipo: esperada.tipo,
        senha_errada: true,
        bloqueado: !restantes,
        tentativas_restantes: restantes,
        mensagem: restantes
          ? 'Senha incorreta. Restam ' + restantes + ' tentativa(s).'
          : 'Senha incorreta 5 vezes: link bloqueado por ' + BLOQUEIO_MIN + ' minutos.',
      },
    }
  }

  if (rec.getInt('senha_tentativas') > 0) {
    rec.set('senha_tentativas', 0)
    $app.save(rec)
  }
  return null
}

module.exports = { senhaEsperada, dica, conferir }
