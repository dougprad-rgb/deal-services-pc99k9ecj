import pb from '@/lib/pocketbase/client'
export interface OfflineItem {
  id: string
  timestamp: number
  tipo: 'recepcao' | 'update_os_status' | 'adicionar_peca' | 'adicionar_servico'
  dados: any
}

const STORAGE_KEY = 'oficina_offline_queue_v1'

class OfflineSyncManager {
  private queue: OfflineItem[] = []
  private listeners: Array<() => void> = []
  private isSyncing = false

  constructor() {
    this.loadQueue()
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.syncNow()
      })
    }
  }

  private loadQueue() {
    try {
      const data = localStorage.getItem(STORAGE_KEY)
      if (data) {
        this.queue = JSON.parse(data)
      }
    } catch (_) {
      this.queue = []
    }
  }

  private saveQueue() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.queue))
    } catch {
      /* intentionally ignored */
    }
    this.notify()
  }

  private notify() {
    this.listeners.forEach((listener) => listener())
  }

  public subscribe(listener: () => void) {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  public getQueueCount(): number {
    return this.queue.length
  }

  public getQueue(): OfflineItem[] {
    return [...this.queue]
  }

  public isOnline(): boolean {
    return typeof navigator !== 'undefined' ? navigator.onLine : true
  }

  public enqueue(tipo: OfflineItem['tipo'], dados: any): string {
    const id = 'offline_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now()
    const item: OfflineItem = {
      id,
      timestamp: Date.now(),
      tipo,
      dados,
    }
    this.queue.push(item)
    this.saveQueue()

    if (this.isOnline()) {
      this.syncNow()
    }

    return id
  }

  public async syncNow(): Promise<{ success: boolean; synced: number }> {
    if (this.isSyncing || this.queue.length === 0 || !this.isOnline()) {
      return { success: false, synced: 0 }
    }

    this.isSyncing = true
    try {
      const operationsToSync = this.queue.map((item) => ({
        localId: item.id,
        tipo: item.tipo,
        dados: item.dados,
      }))

      const backendUrl = import.meta.env.VITE_POCKETBASE_URL || ''
      const res = await fetch(`${backendUrl}/backend/v1/sincronizar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Rota exige login (multiempresa: só grava em empresas do usuário).
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify({ operacoes: operationsToSync }),
      })

      if (res.ok) {
        const json = await res.json()
        const resultados = json.resultados || []
        // Remove only the items that succeeded
        const succeededIds = new Set(
          resultados.filter((r: any) => r.status === 'sucesso').map((r: any) => r.localId),
        )

        this.queue = this.queue.filter((item) => !succeededIds.has(item.id))
        this.saveQueue()
        return { success: true, synced: succeededIds.size }
      }
    } catch (err) {
      console.warn('Erro ao sincronizar offline:', err)
    } finally {
      this.isSyncing = false
    }

    return { success: false, synced: 0 }
  }
}

export const offlineSync = new OfflineSyncManager()
