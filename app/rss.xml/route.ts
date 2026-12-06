import { NextResponse } from "next/server"
import { getLatestArticles } from "@/lib/data/articles-db"
import { SITE_CONFIG } from "@/lib/constants"

export const revalidate = 300

function escapeXml(str: string): string {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;")
}

export async function GET() {
    const articles = await getLatestArticles(30)
    const baseUrl = SITE_CONFIG.url

    const itemsXml = articles
        .map((article) => {
            const link = `${baseUrl}/noticia/${article.slug}`
            const pubDate = new Date(article.date).toUTCString()
            const description = escapeXml(article.summary || article.title)
            return `
    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${escapeXml(article.category)}</category>
      <description>${description}</description>
      ${article.image ? `<enclosure url="${escapeXml(article.image)}" type="image/jpeg" />` : ""}
    </item>`
        })
        .join("")

    const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_CONFIG.name)}</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>${escapeXml(SITE_CONFIG.description)}</description>
    <language>pt-BR</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${escapeXml(baseUrl)}/rss.xml" rel="self" type="application/rss+xml" />${itemsXml}
  </channel>
</rss>`

    return new NextResponse(rss, {
        headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
    })
}
