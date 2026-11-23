import pb from '@/lib/pocketbase/client'

/** Documento da tela em PDF (gerado no servidor) e salvo no computador. */
export const documentosService = {
  async salvarPdf(html: string, nome: string) {
    const r = await pb.send<{ nome: string; pdf: string }>('/backend/v1/documentos/pdf', {
      method: 'POST',
      body: { html, nome },
    })
    const bytes = Uint8Array.from(atob(r.pdf), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    const a = document.createElement('a')
    a.href = url
    a.download = r.nome
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  },
}
