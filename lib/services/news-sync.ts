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
    contentEncoded: string
    imageFromRss: string | null
    regionHint: string
}

interface AiArticleResult {
    relevant: boolean
    duplicate: boolean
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
    items: Array<{ id: number; title: string; city: string; category: string; hasImage: boolean }>
}

interface FeedConfig {
    url: string
    sourceName: string
    regionHint: string
    requireRegionalKeyword?: boolean
}

const RSS_FEEDS: FeedConfig[] = [
    {
        url: "https://www.blogdoanderson.com/feed/",
        sourceName: "Blog do Anderson",
        regionHint: "Vitória da Conquista",
    },
    {
        url: "https://www.blogdorodrigoferraz.com.br/feed/",
        sourceName: "Blog do Rodrigo Ferraz",
        regionHint: "Vitória da Conquista",
    },
    {
        url: "https://www.noticiasvca.com.br/feed/",
        sourceName: "Notícias VCA",
        regionHint: "Vitória da Conquista",
    },
    {
        url: "https://www.jornalconquista.com.br/feed/",
        sourceName: "Jornal Conquista",
        regionHint: "Vitória da Conquista",
    },
    {
        url: "https://www.ba.gov.br/comunicacao/feed",
        sourceName: "Secom Bahia",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
    {
        url: "https://www.pm.ba.gov.br/feed/",
        sourceName: "Polícia Militar BA",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
    {
        url: "https://www.bahianoticias.com.br/municipios/rss.xml",
        sourceName: "Bahia Notícias",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
    {
        url: "https://www.bnews.com.br/feed/",
        sourceName: "BNews",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
    {
        url: "https://www.correio24horas.com.br/rss",
        sourceName: "Correio 24h",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
    {
        url: "https://www.atarde.com.br/rss",
        sourceName: "A Tarde",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
    {
        url: "https://g1.globo.com/rss/g1/ba/bahia/",
        sourceName: "G1 Bahia",
        regionHint: "Sudoeste da Bahia",
        requireRegionalKeyword: true,
    },
]

const PRIORITY_LOCAL_REGEX =
    /\b(po[çc][õo]es|planalto|mirante|caetanos|boa nova|barra do cho[çc]a|manoel vitorino|bom jesus da serra|vit[oó]ria da conquista)\b/i

const REGIONAL_KEYWORDS_REGEX =
    /\b(po[çc][õo]es|vit[oó]ria da conquista|conquista|sudoeste|jequi[eé]|brumado|itapetinga|planalto|barra do cho[çc]a|mirante|caetanos|boa nova|manoel vitorino|bom jesus da serra|anag[eé]|c[aâ]ndido sales|guanambi|livramento|encruzilhada|maiquinique|belo campo|tremedal|conde[úu]ba)\b/i

function decodeXmlEntities(text: string): string {
    return text
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;|&#039;/g, "'")
        .replace(/&#8220;|&#8221;/g, '"')
        .replace(/&#8216;|&#8217;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function extractTag(xml: string, tag: string): string {
    const escaped = tag.replace(":", "\\:")
    const regex = new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "i")
    const match = xml.match(regex)
    return match ? match[1].trim() : ""
}

function isValidArticleImage(url: string | null): boolean {
    if (!url || !url.startsWith("http")) return false
    return !/(gravatar|avatar|logo|favicon|icon|1x1|pixel|spacer|blank\.gif)/i.test(url)
}

function extractImageFromRawXml(rawItem: string): string | null {
    // 1. <media:content url="..."> ou <enclosure url="...">
    const mediaMatch =
        rawItem.match(/<(?:media:content|enclosure)[^>]+url=["']([^"']+)["']/i) ||
        rawItem.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)
    if (isValidArticleImage(mediaMatch?.[1] || null)) {
        return mediaMatch![1]
    }

    // 2. <img src="..."> dentro de description ou content:encoded
    const imgMatch = rawItem.match(/<img[^>]+src=["']([^"']+)["']/i)
    if (isValidArticleImage(imgMatch?.[1] || null)) {
        return imgMatch![1]
    }

    return null
}

function parseRssXml(xml: string, feed: FeedConfig): RssItem[] {
    const items: RssItem[] = []
    const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || []

    for (const rawItem of itemMatches) {
        const title = decodeXmlEntities(extractTag(rawItem, "title"))
        const link = extractTag(rawItem, "link").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim()
        const pubDate = extractTag(rawItem, "pubDate")
        const description = decodeXmlEntities(extractTag(rawItem, "description"))
        const contentEncoded = decodeXmlEntities(extractTag(rawItem, "content:encoded"))
        const imageFromRss = extractImageFromRawXml(rawItem)

        if (!title || !link) continue

        if (feed.requireRegionalKeyword) {
            const combined = `${title} ${description} ${contentEncoded}`
            if (!REGIONAL_KEYWORDS_REGEX.test(combined)) {
                continue
            }
        }

        items.push({
            title,
            link,
            pubDate,
            source: feed.sourceName,
            description,
            contentEncoded,
            imageFromRss,
            regionHint: feed.regionHint,
        })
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
        if (jaccard >= 0.4 || intersection >= Math.min(4, target.size)) {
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
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
        })
    } finally {
        clearTimeout(timer)
    }
}

async function extractArticleDetails(item: RssItem): Promise<{ text: string; imageUrl: string | null }> {
    let text = item.contentEncoded.length > item.description.length
        ? item.contentEncoded
        : item.description
    let imageUrl = item.imageFromRss

    // Só pula o fetch da página se o RSS já trouxe matéria completa (> 1800 chars) e imagem
    if (text.length > 1800 && imageUrl) {
        return { text, imageUrl }
    }

    try {
        const res = await fetchWithTimeout(item.link, 7000)
        if (!res.ok) return { text, imageUrl }

        const contentType = res.headers.get("content-type") || ""
        if (!contentType.includes("text/html")) return { text, imageUrl }

        const html = await res.text()

        if (!isValidArticleImage(imageUrl)) {
            const ogImageMatch =
                html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
                html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
                html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i)
            if (isValidArticleImage(ogImageMatch?.[1] || null)) {
                imageUrl = ogImageMatch![1]
            } else {
                imageUrl = null
            }
        }

        const articleMatch =
            html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
            html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)
        const htmlScope = articleMatch ? articleMatch[1] : html

        const paragraphs = Array.from(htmlScope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
            .map((m) => decodeXmlEntities(m[1]))
            .filter(
                (p) =>
                    p.length > 25 &&
                    !/cookie|pol[ií]tica de privacidade|assinante|cadastre-se|leia tamb[eé]m|compartilhe|clique aqui para cancelar|acompanhe o .* no google|fonte preferida/i.test(p)
            )
            .map((p) => p.replace(/Acompanhe mais registros e informa[çc][õo]es do[\s\S]*$/i, "").trim())
            .filter((p) => p.length > 25)
            .slice(0, 30)

        const pageText = paragraphs.join("\n\n")
        if (pageText.length > text.length) {
            text = pageText
        }

        return { text, imageUrl }
    } catch {
        return { text, imageUrl }
    }
}

async function rewriteWithGemini(
    item: RssItem,
    extractedText: string,
    recentTitles: string[]
): Promise<AiArticleResult | null> {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY não configurada.")
    }

    const categoriesList = SITE_CONFIG.categories.join(", ")
    const citiesList = SITE_CONFIG.cities.join(", ")

    const recentContext = recentTitles
        .slice(0, 40)
        .map((t, i) => `${i + 1}. ${t}`)
        .join("\n")

    const prompt = `Você é editor-chefe do portal "Portal do Sudoeste" (Poções, Vitória da Conquista e Sudoeste da Bahia).

Analise a notícia coletada abaixo e compare com as manchetes JÁ PUBLICADAS no portal.

Manchetes JÁ PUBLICADAS no portal (se tratar do MESMO fato/ocorrência de qualquer uma abaixo, marque "duplicate": true):
${recentContext}

Regras:
1. "relevant": true apenas se for notícia jornalística real de interesse para Poções, Vitória da Conquista ou Sudoeste da Bahia. Marque false para publicidade, sorteio, horóscopo, vagas genéricas fora da região ou nota sem substância.
2. "duplicate": true se tratar do MESMO fato/ocorrência de alguma das manchetes já existentes acima (mesmo que escrita com outras palavras).
3. "title": manchete jornalística direta e informativa em português, com verbo ativo e sem caixa alta total.
4. "summary": resumo objetivo em 1 ou 2 frases (máximo 200 caracteres).
5. "content": reescreva a matéria em HTML limpo usando apenas <p> (e <h2> se tiver mais de 4 parágrafos), seguindo ESTAS REGRAS RÍGIDAS DE FIDELIDADE:
   - Divida em 2 a 5 parágrafos proporcionais aos fatos do texto original (sem encher linguiça se a nota original for curta).
   - PRESERVE OBRIGATORIAMENTE todos os nomes próprios, ruas, bairros, siglas e órgãos citados no original (ex: 7º BBM, 77ª CIPM, DPT, IML, Samu, prefeituras, delegacias, etc.).
   - ATRIBUIÇÃO JORNALÍSTICA (MUITO IMPORTANTE): Sempre que a matéria tratar de reclamações, denúncias, acidentes ou falhas atribuídas a órgãos públicos ou empresas (como Embasa, Coelba, Prefeituras, concessionárias, etc.) sem nota oficial da própria empresa no texto, use termos de atribuição como "segundo informações divulgadas pelo ${item.source}", "conforme relatos" ou "teria causado", evitando afirmar categoricamente em nome do Portal do Sudoeste.
   - PROIBIDO inventar ou supor órgãos, serviços de socorro (como Samu, Bombeiros ou Polícia se não estiverem escritos no original), adjetivos dramáticos ou fatos ausentes no texto.
   - NÃO inclua o crédito da fonte dentro do campo content (o sistema adicionará automaticamente ao final).
6. "category": escolha exatamente uma entre: ${categoriesList}.
7. "city": identifique com precisão a cidade onde o fato ocorreu (ex: Poções, Vitória da Conquista, Jequié, Planalto, Brumado, Itapetinga, Barra do Choça, Mirante, Encruzilhada, Maiquinique, etc.). Só use "Região" se envolver múltiplas cidades sem foco único.
8. "tags": 3 a 5 palavras-chave curtas (inclua o nome da cidade).

Notícia coletada:
Fonte: ${item.source}
Título original: ${item.title}
Texto completo disponível:
${extractedText.slice(0, 8000)}`

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0.1,
                    responseSchema: {
                        type: "OBJECT",
                        properties: {
                            relevant: { type: "BOOLEAN" },
                            duplicate: { type: "BOOLEAN" },
                            title: { type: "STRING" },
                            summary: { type: "STRING" },
                            content: { type: "STRING" },
                            category: { type: "STRING" },
                            city: { type: "STRING" },
                            tags: { type: "ARRAY", items: { type: "STRING" } },
                        },
                        required: ["relevant", "duplicate", "title", "summary", "content", "category", "city", "tags"],
                    },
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
        const res = await fetchWithTimeout(imageUrl, 6000)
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
    const maxItems = Math.min(Math.max(options?.maxItems ?? 6, 1), 10)
    const publishDirectly = options?.publishDirectly ?? false

    const supabase = createAdminClient()
    const result: SyncNewsResult = {
        scanned: 0,
        added: 0,
        skipped: 0,
        errors: [],
        items: [],
    }

    // 1. Buscar último ID e as últimas 200 notícias JÁ PUBLICADAS (rascunhos não bloqueiam nova coleta)
    const [{ data: latestRow }, { data: publishedPosts }] = await Promise.all([
        supabase
            .from("posts")
            .select("id")
            .order("id", { ascending: false })
            .limit(1),
        supabase
            .from("posts")
            .select("title")
            .not("title", "ilike", "[RASCUNHO]%")
            .order("date", { ascending: false })
            .limit(200),
    ])

    const publishedTitles = (publishedPosts || []).map((p) => p.title || "")
    const existingTitleSets = publishedTitles.map((t) => normalizeWords(t))
    let currentId = latestRow && latestRow.length > 0 ? latestRow[0].id : 0

    // 2. Coletar itens em paralelo de todos os feeds regionais diretos
    const feedResults = await Promise.all(
        RSS_FEEDS.map(async (feed) => {
            try {
                const res = await fetchWithTimeout(feed.url, 6000)
                if (!res.ok) {
                    result.errors.push(`Feed ${feed.sourceName} retornou HTTP ${res.status}`)
                    return []
                }
                const xml = await res.text()
                return parseRssXml(xml, feed).slice(0, 10)
            } catch (err: any) {
                result.errors.push(`Erro ao ler feed ${feed.sourceName}: ${err.message}`)
                return []
            }
        })
    )

    const allItems = feedResults.flat()

    // Priorizar notícias de Poções e microrregião e ordenar das mais recentes para as mais antigas
    allItems.sort((a, b) => {
        const prioA = PRIORITY_LOCAL_REGEX.test(`${a.title} ${a.description}`) ? 1 : 0
        const prioB = PRIORITY_LOCAL_REGEX.test(`${b.title} ${b.description}`) ? 1 : 0
        if (prioA !== prioB) return prioB - prioA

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
            const details = await extractArticleDetails(item)
            if (details.text.length < 150) {
                result.skipped++
                continue
            }

            const ai = await rewriteWithGemini(item, details.text, publishedTitles)

            if (!ai || !ai.relevant || ai.duplicate) {
                result.skipped++
                continue
            }

            if (isSimilarTitle(ai.title, existingTitleSets)) {
                result.skipped++
                continue
            }

            // Usar link direto da imagem externa (sem copiar para o Supabase Storage)
            const externalImageUrl = isValidArticleImage(details.imageUrl) ? details.imageUrl : null
            const safeSourceUrl = item.link.replace(/"/g, "&quot;")
            const contentWithoutTrailingCredit = ai.content
                .replace(/<p>\s*<em>\s*Com informa[çc][õo]es de[\s\S]*?<\/em>\s*<\/p>\s*$/i, "")
                .trim()
            const finalContent = `${contentWithoutTrailingCredit}\n<p><em>Com informações de <a href="${safeSourceUrl}" target="_blank" rel="noopener noreferrer">${item.source}</a>.</em></p>`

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
                    content: finalContent,
                    category: validCategory,
                    city: ai.city || item.regionHint,
                    image_url: externalImageUrl,
                    tags: Array.isArray(ai.tags) ? ai.tags.slice(0, 5) : [],
                    featured: false,
                    author: "Redação Portal",
                    date: new Date().toISOString(),
                    views: 0,
                },
            ])

            if (insertError) {
                result.errors.push(`Erro ao inserir "${ai.title}": ${insertError.message}`)
                continue
            }

            if (publishDirectly) {
                publishedTitles.unshift(ai.title)
                existingTitleSets.push(normalizeWords(ai.title))
            }
            result.added++
            result.items.push({
                id: currentId,
                title: finalTitle,
                city: ai.city || item.regionHint,
                category: validCategory,
                hasImage: !!externalImageUrl,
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
