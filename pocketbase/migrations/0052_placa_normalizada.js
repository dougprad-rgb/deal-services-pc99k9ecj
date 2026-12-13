/**
 * Placa única no país: um veículo por placa. O índice único já existe (0001), mas as placas
 * foram gravadas com hífen ("ABC-1D23"), e um cadastro sem hífen passaria pelo índice como se
 * fosse outra. Normaliza as placas já gravadas para a forma canônica (maiúsculas, só letras e
 * números), igual ao que app e web passam a gravar. Sem volta: a forma normalizada é a correta.
 */
migrate(
  (app) => {
    // SQL direto: tira hífen, espaço e ponto e põe em maiúsculas (placa só tem esses separadores).
    app
      .db()
      .newQuery(
        "UPDATE veiculos SET placa = UPPER(REPLACE(REPLACE(REPLACE(placa, '-', ''), ' ', ''), '.', '')) WHERE placa <> UPPER(REPLACE(REPLACE(REPLACE(placa, '-', ''), ' ', ''), '.', ''))",
      )
      .execute()
  },
  () => {
    // Sem reversão: não recriamos os hífens.
  },
)
