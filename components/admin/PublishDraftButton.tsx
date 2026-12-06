"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { publishDraftAction } from "@/lib/actions/posts"

export function PublishDraftButton({ articleId }: { articleId: string }) {
    const [loading, setLoading] = useState(false)
    const router = useRouter()

    async function handlePublish() {
        setLoading(true)
        try {
            const res = await publishDraftAction(articleId)
            if (res.error) {
                alert(res.error)
            } else {
                router.refresh()
            }
        } finally {
            setLoading(false)
        }
    }

    return (
        <button
            type="button"
            onClick={handlePublish}
            disabled={loading}
            className="text-green-700 font-semibold hover:underline disabled:opacity-50"
        >
            {loading ? "Publicando..." : "Publicar agora"}
        </button>
    )
}
