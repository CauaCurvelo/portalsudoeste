import { supabase } from '@/lib/supabase'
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
        .order('views', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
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
    const { data, error } = await supabase
        .from('posts')
        .select('views')
    
    if (error || !data) return 0
    return data.reduce((acc, curr) => acc + (curr.views || 0), 0)
}

export const getArticlesWithVideo = cache(async (limit = 4): Promise<Article[]> => {
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .not('title', 'ilike', '[RASCUNHO]%')
        .ilike('content', '%<iframe%youtube%')
        .order('date', { ascending: false })
        .limit(limit)

    if (error || !data) return []
    return data.map(toArticle)
})

// ─── Query para Administração (com busca e paginação) ─────────────────────────
export async function getAdminArticles({
    query = '',
    page = 1,
    limit = 20,
    category = ''
}: {
    query?: string
    page?: number
    limit?: number
    category?: string
}) {
    let supabaseQuery = supabase
        .from('posts')
        .select('*', { count: 'exact' })
        .order('date', { ascending: false })

    if (query) {
        supabaseQuery = supabaseQuery.or(`title.ilike.%${query}%,content.ilike.%${query}%`)
    }

    if (category) {
        supabaseQuery = supabaseQuery.eq('category', category)
    }

    const from = (page - 1) * limit
    const to = from + limit - 1

    const { data, count, error } = await supabaseQuery.range(from, to)

    return {
        articles: (data || []).map(toArticle),
        total: count || 0,
        error
    }
}

// ─── Incrementar visualizações ────────────────────────────────────────────────
export async function incrementViews(id: string) {
    await supabase.rpc('increment_views', { post_id: parseInt(id) })
}
