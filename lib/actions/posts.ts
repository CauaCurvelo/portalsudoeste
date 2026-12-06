"use server"

import { supabase, createAdminClient } from "@/lib/supabase"
import { slugify } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { isAdminAuthenticated } from "@/lib/auth"
import { runRegionalNewsSync } from "@/lib/services/news-sync"
import { SITE_CONFIG } from "@/lib/constants"

export interface CreatePostData {
    title: string
    content: string
    summary: string
    category: string
    city: string
    imageUrl: string
    tags: string
    featured: boolean
}

export async function createPostAction(formData: FormData) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }
    const admin = createAdminClient()
    const title = (formData.get("title") as string)?.trim()
    const content = (formData.get("content") as string)?.trim()
    const summary = (formData.get("summary") as string)?.trim()
    const category = (formData.get("category") as string)?.trim()
    const city = (formData.get("city") as string)?.trim()
    const imageUrl = (formData.get("image_url") as string)?.trim()
    const tagsRaw = (formData.get("tags") as string)?.trim()
    const featured = formData.get("featured") === "on"
    const status = formData.get("status") as string
    const customDateRaw = (formData.get("date") as string)?.trim()
    const parsedDate = customDateRaw ? new Date(customDateRaw) : null
    const postDate = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date().toISOString()

    if (!title || !content) {
        return { error: "Título e conteúdo são obrigatórios." }
    }

    // Handle Draft Status
    let finalTitle = title
    if (status === "draft" && !title.startsWith("[RASCUNHO]")) {
        finalTitle = `[RASCUNHO] ${title}`
    }

    // Generate unique slug
    const baseSlug = slugify(finalTitle)
    const timestamp = Date.now()
    const slug = `${baseSlug}-${timestamp}`

    const tags = tagsRaw
        ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean)
        : []

    // Query highest current ID to manually increment
    let nextId = 1
    const { data: maxIdData } = await admin.from('posts').select('id').order('id', { ascending: false }).limit(1)
    if (maxIdData && maxIdData.length > 0) {
        nextId = maxIdData[0].id + 1
    }

    const { data, error } = await admin
        .from("posts")
        .insert([{
            id: nextId,
            title: finalTitle,
            slug,
            content,
            summary,
            category: category || "Notícias",
            city: city || null,
            image_url: imageUrl || null,
            tags,
            featured,
            author: "Redação Portal",
            date: postDate,
            views: 0,
        }])
        .select("slug")
        .single()

    if (error) {
        console.error("Error creating post:", error)
        return { error: "Erro ao publicar a notícia. Tente novamente." }
    }

    revalidatePath("/")
    revalidatePath("/noticias")
    revalidatePath("/admin/noticias")

    redirect(`/admin/noticias?created=${data.slug}`)
}

export async function deletePostAction(id: string) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }
    const admin = createAdminClient()
    const { error } = await admin
        .from("posts")
        .delete()
        .eq("id", parseInt(id))

    if (error) {
        return { error: "Erro ao excluir a notícia." }
    }

    revalidatePath("/")
    revalidatePath("/noticias")
    revalidatePath("/admin/noticias")

    return { success: true }
}

export async function updatePostAction(id: number, data: {
    title: string
    content: string
    summary: string
    category: string
    city: string | null
    image_url: string | null
    tags: string[]
    featured: boolean
    date?: string
}) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }
    const admin = createAdminClient()

    const { error } = await admin
        .from("posts")
        .update(data)
        .eq("id", id)

    if (error) {
        console.error("Error updating post:", error)
        return { error: "Erro ao salvar: " + error.message }
    }

    revalidatePath("/")
    revalidatePath("/noticias")
    revalidatePath("/noticia/[slug]", "page")
    revalidatePath("/admin/noticias")

    return { success: true }
}

export async function uploadImageAction(formData: FormData) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }
    const file = formData.get("file") as File
    if (!file || file.size === 0) {
        return { error: "Nenhum arquivo selecionado." }
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/jpg"]
    if (!allowedTypes.includes(file.type)) {
        return { error: "Tipo de arquivo não permitido. Use JPG, PNG, WebP ou GIF." }
    }

    if (file.size > 4 * 1024 * 1024) {
        return { error: "Arquivo muito grande. Limite máximo de 4MB." }
    }

    const admin = createAdminClient()
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg"
    const fileName = `uploads/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`

    const { data, error } = await admin.storage
        .from("media")
        .upload(fileName, file, { contentType: file.type, upsert: false })

    if (error) {
        return { error: "Erro no upload: " + error.message }
    }

    const { data: urlData } = admin.storage.from("media").getPublicUrl(data.path)
    return { url: urlData.publicUrl }
}

export async function bulkImportAction(jsonString: string) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }
    try {
        const items = JSON.parse(jsonString)
        if (!Array.isArray(items)) {
            return { error: "O JSON deve ser um array." }
        }

        const admin = createAdminClient()

        // Fetch max ID once to start incrementing
        let currentId = 1
        const { data: maxIdData } = await admin.from('posts').select('id').order('id', { ascending: false }).limit(1)
        if (maxIdData && maxIdData.length > 0) {
            currentId = maxIdData[0].id
        }

        let added = 0
        const errors: string[] = []
        for (const item of items) {
            currentId++
            const baseSlug = slugify(item.title)
            const timestamp = Date.now() + added
            const slug = `${baseSlug}-${timestamp}`

            const { error } = await admin.from('posts').insert([{
                id: currentId,
                title: item.title,
                slug,
                content: item.content,
                summary: item.summary,
                category: item.category || "Notícias",
                city: item.city || null,
                image_url: item.image_url || null,
                tags: item.tags || [],
                featured: !!item.featured,
                author: "Redação Portal",
                date: new Date().toISOString(),
                views: 0,
            }])

            if (error) {
                console.error("Error bulk inserting item:", error.message, item.title)
                errors.push(`"${item.title}": ${error.message}`)
                continue
            }
            added++
        }

        revalidatePath("/")
        revalidatePath("/noticias")
        revalidatePath("/admin/noticias")

        if (errors.length > 0 && added === 0) {
            return { error: "Nenhuma notícia foi inserida. Erros: " + errors.join(" | ") }
        }

        return { success: true, added, errors }

    } catch (err: any) {
        return { error: "Erro ao processar JSON: " + err.message }
    }
}

export async function publishDraftAction(id: string) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }

    const numericId = parseInt(id, 10)
    if (Number.isNaN(numericId)) {
        return { error: "ID inválido." }
    }

    const admin = createAdminClient()
    const { data: post, error: fetchError } = await admin
        .from("posts")
        .select("title, slug")
        .eq("id", numericId)
        .single()

    if (fetchError || !post) {
        return { error: "Post não encontrado." }
    }

    const cleanTitle = post.title.replace(/^\[RASCUNHO\]\s*/i, "").trim()

    const { error: updateError } = await admin
        .from("posts")
        .update({
            title: cleanTitle,
            date: new Date().toISOString(),
        })
        .eq("id", numericId)

    if (updateError) {
        return { error: "Erro ao publicar rascunho: " + updateError.message }
    }

    revalidatePath("/")
    revalidatePath("/noticias")
    revalidatePath("/noticia/[slug]", "page")
    revalidatePath("/admin/noticias")

    return { success: true, slug: post.slug }
}

export async function triggerNewsSyncAction() {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }

    try {
        const result = await runRegionalNewsSync({
            maxItems: 6,
            publishDirectly: false,
        })
        return { success: true, result }
    } catch (err: any) {
        return { error: err.message || "Erro ao sincronizar notícias." }
    }
}

export async function formatArticleWithAiAction(rawText: string) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }

    const text = rawText?.trim()
    if (!text || text.length < 40) {
        return { error: "Cole um texto ou release com pelo menos 40 caracteres para formatar." }
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
        return { error: "GEMINI_API_KEY não configurada." }
    }

    try {
        const categoriesList = SITE_CONFIG.categories.join(", ")
        const citiesList = SITE_CONFIG.cities.join(", ")

        const prompt = `Você é editor do "Portal do Sudoeste" (Poções e Sudoeste da Bahia).
Organize o texto/release abaixo no padrão jornalístico do portal sem inventar nenhum fato, nome, número ou informação que não esteja no original.

Regras:
- "title": manchete jornalística clara em português (sem caixa alta total).
- "summary": resumo objetivo em 1 a 2 frases (máximo 200 caracteres).
- "content": texto completo organizado em HTML limpo usando <p> e <h2> nos subtítulos naturais, preservando 100% dos fatos, nomes e citações do texto enviado.
- "category": escolha exatamente uma entre: ${categoriesList}.
- "city": escolha a cidade principal entre ${citiesList}, ou outra cidade citada, ou deixe vazio se não houver.
- "tags": 3 a 5 palavras-chave separadas por vírgula.

Texto enviado:
${text.slice(0, 9000)}`

        const res = await fetch(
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
                                title: { type: "STRING" },
                                summary: { type: "STRING" },
                                content: { type: "STRING" },
                                category: { type: "STRING" },
                                city: { type: "STRING" },
                                tags: { type: "STRING" },
                            },
                            required: ["title", "summary", "content", "category", "city", "tags"],
                        },
                    },
                }),
            }
        )

        if (!res.ok) {
            return { error: `Erro na IA (${res.status}).` }
        }

        const json = await res.json()
        const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text
        if (!raw) {
            return { error: "A IA não retornou resposta válida." }
        }

        return { success: true, data: JSON.parse(raw) }
    } catch (err: any) {
        return { error: err.message || "Erro ao formatar com IA." }
    }
}

function decodeHtmlEntities(str: string): string {
    return str
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
        .replace(/&quot;/g, '"')
        .replace(/&apos;|&#039;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ")
}

export async function importFromInstagramUrlAction(instagramUrl: string) {
    if (!(await isAdminAuthenticated())) {
        return { error: "Não autorizado." }
    }

    const cleanUrl = instagramUrl?.trim()
    if (!cleanUrl || !/^https?:\/\/(www\.)?instagram\.com\/(p|reel)\//i.test(cleanUrl)) {
        return { error: "Informe um link válido de post ou reel do Instagram (ex: https://www.instagram.com/p/...)." }
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
        return { error: "GEMINI_API_KEY não configurada." }
    }

    try {
        const res = await fetch(cleanUrl, {
            headers: { "User-Agent": "facebookexternalhit/1.1" },
            signal: AbortSignal.timeout(8000),
        })
        if (!res.ok) {
            return { error: `Não foi possível acessar o post (HTTP ${res.status}).` }
        }

        const html = await res.text()
        const rawDesc =
            html.match(/property=["']og:description["']\s+content=["']([^"']*)["']/i)?.[1] ||
            html.match(/content=["']([^"']*)["']\s+property=["']og:description["']/i)?.[1] ||
            ""
        const rawImg =
            html.match(/property=["']og:image["']\s+content=["']([^"']*)["']/i)?.[1] ||
            html.match(/content=["']([^"']*)["']\s+property=["']og:image["']/i)?.[1] ||
            ""

        if (!rawDesc) {
            return { error: "Não foi possível extrair a legenda desse post do Instagram (perfil privado ou bloqueado)." }
        }

        let caption = decodeHtmlEntities(rawDesc).trim()
        // Remove prefixo padrão do Instagram: "41 likes, 0 comments - user on Date: "..."
        const colonQuoteIdx = caption.indexOf(': "')
        if (colonQuoteIdx !== -1 && colonQuoteIdx < 120) {
            caption = caption.slice(colonQuoteIdx + 3)
            if (caption.endsWith('"')) caption = caption.slice(0, -1)
        }
        caption = caption.trim()

        // Salvar imagem no Supabase Storage para não expirar o link temporário do CDN do Instagram
        // Prioriza /media/?size=l (vem em 1080px na proporção original, sem o crop quadrado do og:image)
        let storedImageUrl = ""
        const basePostUrl = cleanUrl.split("?")[0].replace(/\/$/, "")
        const imageCandidates = [
            `${basePostUrl}/media/?size=l`,
            ...(rawImg ? [decodeHtmlEntities(rawImg)] : []),
        ]

        for (const candidateUrl of imageCandidates) {
            if (storedImageUrl) break
            try {
                const imgRes = await fetch(candidateUrl, {
                    redirect: "follow",
                    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36" },
                    signal: AbortSignal.timeout(7000),
                })
                if (imgRes.ok) {
                    const contentType = imgRes.headers.get("content-type") || ""
                    if (!contentType.startsWith("image/")) continue
                    const buffer = await imgRes.arrayBuffer()
                    if (buffer.byteLength > 0 && buffer.byteLength <= 4 * 1024 * 1024) {
                        const admin = createAdminClient()
                        const ext = contentType.split("/")[1]?.split(";")[0]?.replace("jpeg", "jpg") || "jpg"
                        const filePath = `uploads/ig-${Date.now()}.${ext}`
                        const { data: upData, error: upErr } = await admin.storage
                            .from("media")
                            .upload(filePath, buffer, { contentType, upsert: false })
                        if (!upErr && upData) {
                            storedImageUrl = admin.storage.from("media").getPublicUrl(upData.path).data.publicUrl
                        }
                    }
                }
            } catch {
                // Tenta próximo candidato
            }
        }

        const categoriesList = SITE_CONFIG.categories.join(", ")
        const citiesList = SITE_CONFIG.cities.join(", ")

        const prompt = `Você é editor do "Portal do Sudoeste" (Poções e Sudoeste da Bahia).
Transforme a legenda de post do Instagram abaixo em uma notícia completa no padrão do portal, sem inventar fatos, nomes ou números ausentes na legenda.

- "title": manchete jornalística direta em português (sem emojis e sem caixa alta total).
- "summary": resumo objetivo em 1 a 2 frases (máximo 200 caracteres).
- "content": matéria bem estruturada em HTML limpo (<p> e <h2> se necessário), preservando 100% dos fatos da legenda.
- "category": escolha exatamente uma entre: ${categoriesList}.
- "city": escolha a cidade principal entre ${citiesList}, ou outra cidade baiana citada, ou "".
- "tags": 3 a 5 palavras-chave separadas por vírgula.

Legenda do Instagram:
${caption.slice(0, 6000)}`

        const aiRes = await fetch(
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
                                title: { type: "STRING" },
                                summary: { type: "STRING" },
                                content: { type: "STRING" },
                                category: { type: "STRING" },
                                city: { type: "STRING" },
                                tags: { type: "STRING" },
                            },
                            required: ["title", "summary", "content", "category", "city", "tags"],
                        },
                    },
                }),
            }
        )

        if (!aiRes.ok) {
            return { error: `Erro na IA (${aiRes.status}).` }
        }

        const aiJson = await aiRes.json()
        const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text
        if (!rawText) {
            return { error: "A IA não retornou resposta válida." }
        }

        const parsed = JSON.parse(rawText)
        return {
            success: true,
            data: {
                ...parsed,
                imageUrl: storedImageUrl,
            },
        }
    } catch (err: any) {
        return { error: err.message || "Erro ao importar do Instagram." }
    }
}

