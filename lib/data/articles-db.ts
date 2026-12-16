import { supabase, createAdminClient } from '@/lib/supabase'
import { cache } from 'react'

// ─── Tipagem ──────────────────────────────────────────────────────────────────
export interface Article {
    id: string
    slug: string
    title: string
    summary: string
    content: string
    category: string
    city?: string
    author: string
    date: string
    image: string
    featured?: boolean
    views: number
    tags?: string[]
}

// Converte row do Supabase para o formato Article do front-end
function toArticle(row: any): Article {
    return {
        id: String(row.id),
        slug: row.slug,
        title: row.title,
        summary: row.summary || '',
        content: row.content || '',
        category: row.category || 'Notícias',
        city: row.city || undefined,
        author: row.author || 'Redação Portal',
        date: row.date,
        image: row.image_url || `https://picsum.photos/seed/${row.id}/800/600`,
        featured: row.featured || false,
        views: row.views || 0,
        tags: row.tags || [],
    }
}

// ─── Queries ──────────────────────────────────────────────────────────────────

export const getLatestArticles = cache(async (limit = 6): Promise<Article[]> => {
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

export const getFeaturedArticles = cache(async (limit = 5): Promise<Article[]> => {
    // Pega as mais recentes com imagem (equivalente a "destaque")
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .not('image_url', 'is', null)
        .neq('image_url', '')
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

export const getMostReadArticles = cache(async (limit = 5): Promise<Article[]> => {
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .order('views', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

export const getTrendingArticles = cache(async (limit = 4, daysWindow = 14): Promise<Article[]> => {
    const now = new Date()
    const since = new Date(now.getTime() - daysWindow * 24 * 60 * 60 * 1000).toISOString()

    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .gte('date', since)
        .lte('date', now.toISOString())
        .order('views', { ascending: false })
        .order('date', { ascending: false })
        .limit(limit)

    const recentTrending = (!error && data ? data : []).map(toArticle)
    if (recentTrending.length >= limit) {
        return recentTrending
    }

    // Fallback: completa com as mais recentes caso haja poucas matérias na janela
    const latest = await getLatestArticles(limit + recentTrending.length)
    const existingIds = new Set(recentTrending.map((a) => a.id))
    const extras = latest.filter((a) => !existingIds.has(a.id)).slice(0, limit - recentTrending.length)
    return [...recentTrending, ...extras]
})

export const getArticleBySlug = cache(async (slug: string): Promise<Article | null> => {
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .eq('slug', slug)
        .single()

    if (error || !data) return null
    return toArticle(data)
})

export const getArticlesByCategory = cache(async (category: string, limit = 12): Promise<Article[]> => {
    const cleanCategory = category.replace(/[,()%]/g, ' ').trim()
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .or(`category.ilike.%${cleanCategory}%,title.ilike.%${cleanCategory}%`)
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

export const getArticlesByCity = cache(async (city: string, limit = 12): Promise<Article[]> => {
    const cleanCity = city.replace(/[,()%]/g, ' ').trim()
    // Busca na coluna city, mas faz fallback pro título e pro texto se a coluna city estiver vazia
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .or(`city.ilike.%${cleanCity}%,title.ilike.%${cleanCity}%,content.ilike.%${cleanCity}%`)
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

export const getRelatedArticles = cache(async (article: Article, limit = 3): Promise<Article[]> => {
    const numericId = Number(article.id)
    const cleanCategory = (article.category || 'Notícias').replace(/[,()%]/g, ' ').trim()
    const cleanCity = article.city ? article.city.replace(/[,()%]/g, ' ').trim() : ''

    let query = supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .or(`category.ilike.%${cleanCategory}%${cleanCity ? `,city.ilike.%${cleanCity}%` : ''}`)
        .order('date', { ascending: false })
        .limit(limit)

    if (!Number.isNaN(numericId)) {
        query = query.neq('id', numericId)
    }

    const { data, error } = await query

    if (error || !data) return []
    return data.map(toArticle)
})

export async function searchArticles(query: string, limit = 20): Promise<Article[]> {
    const cleanQuery = query.replace(/[,()%]/g, ' ').trim()
    if (!cleanQuery) return []

    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        // Procura em múltiplos campos para garantir que vai achar
        .or(`title.ilike.%${cleanQuery}%,summary.ilike.%${cleanQuery}%,content.ilike.%${cleanQuery}%,category.ilike.%${cleanQuery}%,city.ilike.%${cleanQuery}%`)
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
}

export async function getTotalArticleCount(): Promise<number> {
    const { count } = await supabase
        .from('posts')
        .select('*', { count: 'exact', head: true })
    return count || 0
}

export async function getPublishedTodayCount(): Promise<number> {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    
    const { count } = await supabase
        .from('posts')
        .select('*', { count: 'exact', head: true })
        .gte('date', today.toISOString())

    return count || 0
}

export async function getTopViewsSum(): Promise<number> {
    const { data: rpcTotal, error: rpcError } = await supabase.rpc('get_total_views')
    if (!rpcError && typeof rpcTotal === 'number') {
        return rpcTotal
    }

    const { data, error } = await supabase
        .from('posts')
        .select('views')
        .gt('views', 0)
        .order('views', { ascending: false })
        .limit(1000)
    
    if (error || !data) return 0
    return data.reduce((acc, curr) => acc + (curr.views || 0), 0)
}

export const getArticlesWithVideo = cache(async (limit = 4): Promise<Article[]> => {
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .lte('date', new Date().toISOString())
        .ilike('content', '%<iframe%youtube%')
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

// ─── Query para Administração (com busca, filtro de status e paginação) ───────
export async function getAdminArticles({
    query = '',
    page = 1,
    limit = 20,
    category = '',
    status = 'all',
}: {
    query?: string
    page?: number
    limit?: number
    category?: string
    status?: 'all' | 'published' | 'draft'
}) {
    let supabaseQuery = supabase
        .from('posts')
        .select('*', { count: 'exact' })
        .order('date', { ascending: false })

    if (query) {
        supabaseQuery = supabaseQuery.or(`title.ilike.%${query}%,content.ilike.%${query}%,city.ilike.%${query}%`)
    }

    if (category) {
        supabaseQuery = supabaseQuery.eq('category', category)
    }

    if (status === 'draft') {
        supabaseQuery = supabaseQuery.ilike('title', '[RASCUNHO]%')
    } else if (status === 'published') {
        supabaseQuery = supabaseQuery.not('title', 'ilike', '[RASCUNHO]%')
    }

    const from = (page - 1) * limit
    const to = from + limit - 1

    const [{ data, count, error }, { count: allCount }, { count: draftCount }] = await Promise.all([
        supabaseQuery.range(from, to),
        supabase.from('posts').select('*', { count: 'exact', head: true }),
        supabase.from('posts').select('*', { count: 'exact', head: true }).ilike('title', '[RASCUNHO]%'),
    ])

    const totalAll = allCount || 0
    const totalDrafts = draftCount || 0

    return {
        articles: (data || []).map(toArticle),
        total: count || 0,
        counts: {
            all: totalAll,
            drafts: totalDrafts,
            published: Math.max(0, totalAll - totalDrafts),
        },
        error
    }
}

// ─── Incrementar visualizações ────────────────────────────────────────────────
export async function incrementViews(id: string) {
    const numericId = parseInt(id, 10)
    if (Number.isNaN(numericId)) return

    const admin = createAdminClient()
    const { error: rpcError } = await admin.rpc('increment_views', { post_id: numericId })

    if (rpcError) {
        // Fallback caso a função SQL increment_views não exista no Supabase
        const { data } = await admin
            .from('posts')
            .select('views')
            .eq('id', numericId)
            .single()

        if (data) {
            await admin
                .from('posts')
                .update({ views: (data.views || 0) + 1 })
                .eq('id', numericId)
        }
    }
}
