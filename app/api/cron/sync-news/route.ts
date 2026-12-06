import { NextRequest, NextResponse } from "next/server"
import { runRegionalNewsSync } from "@/lib/services/news-sync"

export const runtime = "nodejs"
export const maxDuration = 60

async function handleSync(req: NextRequest) {
    const cronSecret = process.env.CRON_SECRET
    const authHeader = req.headers.get("authorization")

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 })
    }

    try {
        const { searchParams } = new URL(req.url)
        const maxItems = Number(searchParams.get("limit") || "4")
        const publishDirectly = searchParams.get("publish") === "true"

        const result = await runRegionalNewsSync({
            maxItems: Number.isNaN(maxItems) ? 4 : maxItems,
            publishDirectly,
        })

        return NextResponse.json({
            success: true,
            ...result,
        })
    } catch (error: any) {
        console.error("Erro no cron sync-news:", error)
        return NextResponse.json(
            { success: false, error: error.message || "Erro interno" },
            { status: 500 }
        )
    }
}

export async function GET(req: NextRequest) {
    return handleSync(req)
}

export async function POST(req: NextRequest) {
    return handleSync(req)
}
