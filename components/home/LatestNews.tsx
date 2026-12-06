import { getFeaturedArticles, getLatestArticles } from "@/lib/data/articles-db"
import { ArticleCard } from "@/components/news/ArticleCard"

export async function LatestNews() {
    const [featured, latest] = await Promise.all([
        getFeaturedArticles(5),
        getLatestArticles(11),
    ])

    const heroIds = new Set(featured.map((a) => a.id))
    const uniqueLatest = latest.filter((a) => !heroIds.has(a.id)).slice(0, 6)
    const itemsToShow = uniqueLatest.length > 0 ? uniqueLatest : latest.slice(0, 6)

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {itemsToShow.map((article) => (
                <ArticleCard key={article.id} article={article} />
            ))}
        </div>
    )
}
