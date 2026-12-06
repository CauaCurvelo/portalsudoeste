import { createAdminClient } from "@/lib/supabase"
import { SITE_CONFIG } from "@/lib/constants"
import { slugify } from "@/lib/utils"
import { revalidatePath } from "next/cache"

export interface RssItem {
    title: string
    link: string
    pubDate: string
    source: string
    description: string
    regionHint: string
}

interface AiArticleResult {
    relevant: boolean
    title: string
    summary: string
    content: string
    category: string
    city: string
    tags: string[]
}

export interface SyncNewsResult {
    scanned: number
    added: number
    skipped: number
    errors: string[]
    items: Array<{ id: number; title: string; city: string; category: string }>
}

const RSS_FEEDS: Array<{ url: string; regionHint: string }> = [
    {
        url: "https://news.google.com/rss/search?q=%22Po%C3%A7%C3%B5es%22+Bahia+when:2d&hl=pt-BR&gl=BR&ceid=BR:pt-419",
        regionHint: "Poções",
    },
    {
        url: "https://news.google.com/rss/search?q=%22Vit%C3%B3ria+da+Conquista%22+when:1d&hl=pt-BR&gl=BR&ceid=BR:pt-419",
        regionHint: "Vitória da Conquista",
    },
    {
        url: "https://news.google.com/rss/search?q=(%22Sudoeste+da+Bahia%22+OR+%22Jequi%C3%A9%22+OR+%22Brumado%22+OR+%22Itapetinga%22+OR+%22Barra+do+Cho%C3%A7a%22+OR+%22Planalto%22)+Bahia+when:1d&hl=pt-BR&gl=BR&ceid=BR:pt-419",
        regionHint: "Sudoeste da Bahia",
    },
]

function decodeXmlEntities(text: string): string {
    return text
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function extractTag(xml: string, tag: string): string {
    const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")
    const match = xml.match(regex)
    return match ? match[1].trim() : ""
}

function parseRssXml(xml: string, regionHint: string): RssItem[] {
    const items: RssItem[] = []
    const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || []

    for (const rawItem of itemMatches) {
        const rawTitle = decodeXmlEntities(extractTag(rawItem, "title"))
        const link = extractTag(rawItem, "link").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim()
        const pubDate = extractTag(rawItem, "pubDate")
        const source = decodeXmlEntities(extractTag(rawItem, "source")) || "Imprensa Regional"
        const description = decodeXmlEntities(extractTag(rawItem, "description"))

        // Google News coloca " - Nome do Veículo" no fim do título
        const cleanTitle = rawTitle.replace(/\s+-\s+[^-]+$/, "").trim() || rawTitle

        if (cleanTitle && link) {
            items.push({
                title: cleanTitle,
                link,
                pubDate,
                source,
                description,
                regionHint,
            })
        }
    }

    return items
}

function normalizeWords(text: string): Set<string> {
    const normalized = text
        .replace(/^\[RASCUNHO\]\s*/i, "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")

    const words = normalized
        .split(/\s+/)
        .filter((w) => w.length > 3)

    return new Set(words)
}

function isSimilarTitle(title: string, existingSets: Set<string>[]): boolean {
    const target = normalizeWords(title)
    if (target.size === 0) return false

    for (const existing of existingSets) {
        let intersection = 0
        for (const w of target) {
            if (existing.has(w)) intersection++
        }
        const union = target.size + existing.size - intersection
        const jaccard = union > 0 ? intersection / union : 0
        if (jaccard >= 0.45 || intersection >= Math.min(4, target.size)) {
            return true
        }
    }
    return false
}

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        return await fetch(url, {
            signal: controller.signal,
            redirect: "follow",
            headers: {
                "User-Agent": "Mozilla/5.0 (compatible; PortalDoSudoesteBot/1.0)",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
        })
    } finally {
        clearTimeout(timer)
    }
}

async function extractArticleDetails(url: string): Promise<{ text: string; imageUrl: string | null; finalUrl: string }> {
    try {
        const res = await fetchWithTimeout(url, 6000)
        const finalUrl = res.url || url
        if (!res.ok) return { text: "", imageUrl: null, finalUrl }

        const contentType = res.headers.get("content-type") || ""
        if (!contentType.includes("text/html")) {
            return { text: "", imageUrl: null, finalUrl }
        }

        const html = await res.text()

        // Ignorar página intermediária do Google News caso não redirecione via HTTP
        if (finalUrl.includes("news.google.com")) {
            return { text: "", imageUrl: null, finalUrl }
        }

        const ogImageMatch =
            html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
        const imageUrl = ogImageMatch?.[1]?.startsWith("http") ? ogImageMatch[1] : null

        // Extrair parágrafos relevantes
        const paragraphs = Array.from(html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
            .map((m) => decodeXmlEntities(m[1]))
            .filter((p) => p.length > 45 && !/cookie|pol[ií]tica de privacidade|assinante|cadastre-se/i.test(p))
            .slice(0, 10)

        return {
            text: paragraphs.join("\n\n"),
            imageUrl,
            finalUrl,
        }
    } catch {
        return { text: "", imageUrl: null, finalUrl: url }
    }
}

async function rewriteWithGemini(item: RssItem, extractedText: string): Promise<AiArticleResult | null> {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY não configurada.")
    }

    const categoriesList = SITE_CONFIG.categories.join(", ")
    const citiesList = SITE_CONFIG.cities.join(", ")

    const sourceMaterial = extractedText.length > 120
        ? extractedText.slice(0, 4500)
        : `${item.title}. ${item.description}`

    const prompt = `Você é editor-chefe do portal de notícias "Portal do Sudoeste" (Poções e Sudoeste da Bahia).
Analise a notícia abaixo e retorne APENAS um JSON válido com os campos:
- "relevant": boolean (true se for uma notícia jornalística real relevante para Poções, Vitória da Conquista ou região Sudoeste da Bahia; false para anúncios, horóscopos, ou notícias sem relação regional).
- "title": string (manchete jornalística clara em português, sem caixa alta total).
- "summary": string (resumo objetivo em 1 ou 2 frases, máximo 200 caracteres).
- "content": string (matéria reescrita em HTML limpo usando apenas <p> e <h2> se necessário, em tom jornalístico imparcial. NUNCA invente fatos, datas, nomes ou números que não estejam no texto original. Termine com: <p><em>Com informações de ${item.source}.</em></p>).
- "category": string (escolha exatamente uma entre: ${categoriesList}).
- "city": string (escolha a cidade principal da notícia entre: ${citiesList}, ou o nome da cidade baiana citada, ou "Região").
- "tags": array de 3 a 5 strings curtas.

Dados coletados:
Região monitorada: ${item.regionHint}
Fonte: ${item.source}
Título original: ${item.title}
Texto/Resumo disponível:
${sourceMaterial}`

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0.3,
                },
            }),
        }
    )

    if (!response.ok) {
        const errText = await response.text()
        throw new Error(`Erro Gemini (${response.status}): ${errText.slice(0, 200)}`)
    }

    const json = await response.json()
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text
    if (!rawText) return null

    const parsed = JSON.parse(rawText) as AiArticleResult
    if (!parsed.title || !parsed.content) return null
    return parsed
}

async function uploadRemoteImage(
    supabase: ReturnType<typeof createAdminClient>,
    imageUrl: string | null
): Promise<string | null> {
    if (!imageUrl || !imageUrl.startsWith("http")) return null

    try {
        const res = await fetchWithTimeout(imageUrl, 5000)
        if (!res.ok) return null

        const contentType = res.headers.get("content-type") || "image/jpeg"
        if (!contentType.startsWith("image/")) return null

        const buffer = await res.arrayBuffer()
        if (buffer.byteLength === 0 || buffer.byteLength > 4 * 1024 * 1024) return null

        const ext = contentType.split("/")[1]?.split(";")[0]?.replace("jpeg", "jpg") || "jpg"
        const filePath = `uploads/auto-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`

        const { data, error } = await supabase.storage
            .from("media")
            .upload(filePath, buffer, { contentType, upsert: false })

        if (error || !data) return null

        return supabase.storage.from("media").getPublicUrl(data.path).data.publicUrl
    } catch {
        return null
    }
}

export async function runRegionalNewsSync(options?: {
    maxItems?: number
    publishDirectly?: boolean
}): Promise<SyncNewsResult> {
    const maxItems = Math.min(Math.max(options?.maxItems ?? 4, 1), 10)
    const publishDirectly = options?.publishDirectly ?? false

    const supabase = createAdminClient()
    const result: SyncNewsResult = {
        scanned: 0,
        added: 0,
        skipped: 0,
        errors: [],
        items: [],
    }

    // 1. Buscar títulos recentes para deduplicação
    const { data: recentPosts } = await supabase
        .from("posts")
        .select("id, title")
        .order("id", { ascending: false })
        .limit(150)

    const existingTitleSets = (recentPosts || []).map((p) => normalizeWords(p.title || ""))
    let currentId = recentPosts && recentPosts.length > 0 ? recentPosts[0].id : 0

    // 2. Coletar itens de todos os feeds RSS
    const allItems: RssItem[] = []
    for (const feed of RSS_FEEDS) {
        try {
            const res = await fetchWithTimeout(feed.url, 6000)
            if (!res.ok) {
                result.errors.push(`Feed ${feed.regionHint} retornou HTTP ${res.status}`)
                continue
            }
            const xml = await res.text()
            const parsed = parseRssXml(xml, feed.regionHint)
            allItems.push(...parsed.slice(0, 8))
        } catch (err: any) {
            result.errors.push(`Erro ao ler feed ${feed.regionHint}: ${err.message}`)
        }
    }

    // Ordenar do mais recente para o mais antigo
    allItems.sort((a, b) => {
        const da = a.pubDate ? new Date(a.pubDate).getTime() : 0
        const db = b.pubDate ? new Date(b.pubDate).getTime() : 0
        return db - da
    })

    // 3. Processar até maxItems notícias inéditas
    for (const item of allItems) {
        if (result.added >= maxItems) break
        result.scanned++

        if (isSimilarTitle(item.title, existingTitleSets)) {
            result.skipped++
            continue
        }

        try {
            const details = await extractArticleDetails(item.link)
            const ai = await rewriteWithGemini(item, details.text)

            if (!ai || !ai.relevant) {
                result.skipped++
                continue
            }

            // Checar similaridade também com o título gerado pela IA
            if (isSimilarTitle(ai.title, existingTitleSets)) {
                result.skipped++
                continue
            }

            const storedImage = await uploadRemoteImage(supabase, details.imageUrl)
            currentId++

            const finalTitle = publishDirectly ? ai.title : `[RASCUNHO] ${ai.title}`
            const slug = `${slugify(ai.title)}-${Date.now()}`

            const validCategory = SITE_CONFIG.categories.includes(ai.category)
                ? ai.category
                : "Notícias"

            const { error: insertError } = await supabase.from("posts").insert([
                {
                    id: currentId,
                    title: finalTitle,
                    slug,
                    summary: ai.summary,
                    content: ai.content,
                    category: validCategory,
                    city: ai.city || item.regionHint,
                    image_url: storedImage,
                    tags: Array.isArray(ai.tags) ? ai.tags.slice(0, 5) : [],
                    featured: false,
                    author: "Redação Portal (Auto)",
                    date: new Date().toISOString(),
                    views: 0,
                },
            ])

            if (insertError) {
                result.errors.push(`Erro ao inserir "${ai.title}": ${insertError.message}`)
                continue
            }

            existingTitleSets.push(normalizeWords(ai.title))
            result.added++
            result.items.push({
                id: currentId,
                title: finalTitle,
                city: ai.city || item.regionHint,
                category: validCategory,
            })
        } catch (err: any) {
            result.errors.push(`Erro ao processar "${item.title}": ${err.message}`)
        }
    }

    if (result.added > 0) {
        revalidatePath("/admin/noticias")
        if (publishDirectly) {
            revalidatePath("/")
            revalidatePath("/noticias")
        }
    }

    return result
}
