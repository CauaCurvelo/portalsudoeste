"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { RefreshCw } from "lucide-react"
import { triggerNewsSyncAction } from "@/lib/actions/posts"

export function SyncNewsButton() {
    const [loading, setLoading] = useState(false)
    const [status, setStatus] = useState<string | null>(null)
    const router = useRouter()

    async function handleSync() {
        setLoading(true)
        setStatus(null)
        try {
            const res = await triggerNewsSyncAction()
            if (res.error) {
                setStatus(`Erro: ${res.error}`)
            } else if (res.result) {
                const { added, skipped } = res.result
                setStatus(
                    added > 0
                        ? `✅ ${added} nova(s) notícia(s) salva(s) como rascunho!`
                        : `Nenhuma notícia inédita encontrada (${skipped} já existentes).`
                )
                router.refresh()
            }
        } catch (err: any) {
            setStatus(`Erro: ${err.message}`)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="flex items-center gap-2 flex-wrap">
            <button
                type="button"
                onClick={handleSync}
                disabled={loading}
                className="flex items-center gap-1.5 bg-[#0F1442] text-white px-3 py-1.5 text-[13px] rounded-sm hover:bg-[#212C7D] transition-colors disabled:opacity-50"
            >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                {loading ? "Coletando..." : "Coletar Notícias (IA)"}
            </button>
            {status && (
                <span className="text-[12px] text-[#3c434a] bg-gray-100 px-2.5 py-1 rounded-sm border border-gray-200">
                    {status}
                </span>
            )}
        </div>
    )
}
