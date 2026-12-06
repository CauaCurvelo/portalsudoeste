import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase"
import { slugify } from "@/lib/utils"
import { SITE_CONFIG } from "@/lib/constants"
import { revalidatePath } from "next/cache"

async function enrichInstagramPostWithAi(caption: string) {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) return null

    try {
        const categoriesList = SITE_CONFIG.categories.join(", ")
        const citiesList = SITE_CONFIG.cities.join(", ")

        const prompt = `Você é editor do "Portal do Sudoeste" (Poções e Sudoeste da Bahia).
Transforme a legenda de post do Instagram abaixo em uma notícia estruturada sem inventar nenhum fato que não esteja na legenda.

- "title": manchete jornalística direta em português (sem emojis e sem caixa alta total).
- "summary": resumo em 1 ou 2 frases (máximo 180 caracteres).
- "content": texto formatado em HTML limpo (<p>) mantendo todas as informações da legenda.
- "category": escolha uma entre: ${categoriesList}.
- "city": escolha a cidade citada entre ${citiesList}, ou outra cidade baiana citada, ou "".

Legenda:
${caption.slice(0, 4000)}`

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
                            },
                            required: ["title", "summary", "content", "category", "city"],
                        },
                    },
                }),
            }
        )
        if (!res.ok) return null
        const json = await res.json()
        const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text
        return raw ? JSON.parse(raw) as { title: string; summary: string; content: string; category: string; city: string } : null
    } catch {
        return null
    }
}

export async function POST(req: Request) {
    try {
        // Verify webhook secret (Bearer token)
        const authHeader = req.headers.get("authorization")
        const secret = process.env.WEBHOOK_SECRET

        if (!secret || authHeader !== `Bearer ${secret}`) {
            console.error("Unauthorized Instagram webhook attempt.")
            return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 })
        }

        const body = await req.json()
        
        // Expected fields from a service like Make.com/Zapier
        const { title, caption, media_url, permalink, timestamp } = body

        if (!caption) {
            return NextResponse.json({ success: false, error: "No caption provided" }, { status: 400 })
        }

        // 1. Check if it contains the hashtag #noticia or #notícia (case-insensitive)
        const hashtagRegex = /#not[ií]cia\b/i
        if (!hashtagRegex.test(caption)) {
            return NextResponse.json({ success: true, message: "Post ignored: does not contain #noticia" })
        }

        // 2. Clean the caption by removing the hashtag
        const cleanedCaption = caption.replace(hashtagRegex, "").trim()

        const supabase = createAdminClient()

        // 3. Download image from Instagram and upload to our own bucket to avoid expiry
        let finalImageUrl = media_url
        if (media_url && media_url.startsWith('http')) {
            try {
                const imgRes = await fetch(media_url)
                const imgBlob = await imgRes.blob()
                const imgExt = media_url.split('?')[0].split('.').pop() || 'jpg'
                const imgPath = `instagram/sync_${Date.now()}.${imgExt}`
                
                const { error: uploadError } = await supabase.storage
                    .from('media')
                    .upload(imgPath, imgBlob, { contentType: imgBlob.type })
                
                if (!uploadError) {
                    finalImageUrl = supabase.storage.from('media').getPublicUrl(imgPath).data.publicUrl
                }
            } catch (err) {
                console.error("Failed to sync Instagram image, using direct URL:", err)
            }
        }

        // 4. Enrich with Gemini AI when available, with clean fallback
        const ai = await enrichInstagramPostWithAi(cleanedCaption)
        const firstLine = cleanedCaption.split('\n')[0].trim()
        const postTitle = title || ai?.title || (firstLine.length > 100 ? firstLine.substring(0, 100) + "..." : firstLine) || "Post do Instagram"
        const postSlug = `${slugify(postTitle)}-${Date.now()}`
        const postCategory = ai?.category && SITE_CONFIG.categories.includes(ai.category) ? ai.category : "Notícias"
        const postCity = ai?.city || null
        const postSummary = ai?.summary || (cleanedCaption.substring(0, 160) + (cleanedCaption.length > 160 ? "..." : ""))
        const postContent = ai?.content || cleanedCaption.replace(/\n/g, '<br>')

        // 5. Query highest current ID to manually increment (required by posts table schema)
        let nextId = 1
        const { data: maxIdData } = await supabase.from('posts').select('id').order('id', { ascending: false }).limit(1)
        if (maxIdData && maxIdData.length > 0) {
            nextId = maxIdData[0].id + 1
        }

        // 6. Create post in database
        const { data, error } = await supabase
            .from('posts')
            .insert([{
                id: nextId,
                title: postTitle,
                slug: postSlug,
                content: postContent,
                summary: postSummary,
                image_url: finalImageUrl,
                category: postCategory,
                city: postCity,
                author: "Instagram Sync",
                date: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString(),
                views: 0,
                featured: false
            }])
            .select()

        if (error) throw error

        // 7. Revalidate frontend
        revalidatePath('/')
        revalidatePath('/noticias')
        revalidatePath('/categoria/instagram')

        return NextResponse.json({ 
            success: true, 
            id: data[0].id,
            slug: postSlug 
        })

    } catch (err: any) {
        console.error("Webhook error:", err)
        return NextResponse.json({ 
            success: false, 
            error: err.message || "Internal server error" 
        }, { status: 500 })
    }
}
