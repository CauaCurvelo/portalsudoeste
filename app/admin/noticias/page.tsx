import { getAdminArticles } from "@/lib/data/articles-db"
import { MessageSquare, Search, ChevronLeft, ChevronRight } from "lucide-react"
import { DeletePostButton } from "@/components/admin/DeletePostButton"
import { PublishDraftButton } from "@/components/admin/PublishDraftButton"
import { SyncNewsButton } from "@/components/admin/SyncNewsButton"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import Link from "next/link"

export default async function AdminNoticiasPage({
    searchParams,
}: {
    searchParams: Promise<{ created?: string; q?: string; page?: string; status?: string }>
}) {
    const params = await searchParams
    const query = typeof params.q === 'string' ? params.q : ''
    const statusParam = params.status === 'published' || params.status === 'draft' ? params.status : 'all'
    const currentPage = params.page ? parseInt(params.page) : 1
    const limit = 20

    const { articles, total, counts } = await getAdminArticles({ 
        query, 
        page: currentPage, 
        limit,
        status: statusParam,
    })

    const totalPages = Math.ceil(total / limit)
    const nowMs = Date.now()

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-2">
                <div className="flex items-center gap-4">
                    <h1 className="text-[23px] text-[#1d2327] font-normal font-sans">Posts</h1>
                    <div className="flex items-center gap-2">
                        <Link href="/admin/noticias/nova" className="bg-[#2271b1] text-white px-3 py-1.5 text-[13px] rounded-sm hover:bg-[#135e96] transition-colors">
                            Adicionar novo
                        </Link>
                        <Link href="/admin/noticias/importar" className="text-[#2271b1] border border-[#2271b1] px-3 py-1.5 text-[13px] rounded-sm hover:bg-blue-50 transition-colors">
                            Importação Rápida
                        </Link>
                        <SyncNewsButton />
                    </div>
                </div>

                <form className="relative flex-1 max-w-sm">
                    <input 
                        type="text" 
                        name="q"
                        defaultValue={query}
                        placeholder="Pesquisar posts..."
                        className="w-full pl-9 pr-4 py-1.5 text-[13px] border border-[#c3c4c7] rounded-sm focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] outline-none"
                    />
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8c8f94]" />
                </form>
            </div>

            {params.created && (
                <div className="bg-green-50 border border-green-200 text-green-700 p-3 rounded-sm text-sm flex items-center gap-2">
                    ✅ Notícia publicada com sucesso!{" "}
                    <Link href={`/noticia/${params.created}`} target="_blank" className="underline font-semibold">
                        Ver no site →
                    </Link>
                </div>
            )}

            {/* Status Links */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <ul className="flex items-center text-[#2271b1] gap-2">
                    <li>
                        <Link
                            href={`/admin/noticias${query ? `?q=${encodeURIComponent(query)}` : ''}`}
                            className={statusParam === 'all' ? "text-[#1d2327] font-semibold" : "hover:underline"}
                        >
                            Tudo <span className="text-[#646970] font-normal">({counts.all})</span>
                        </Link>
                    </li>
                    <span className="text-[#c3c4c7]">|</span>
                    <li>
                        <Link
                            href={`/admin/noticias?status=published${query ? `&q=${encodeURIComponent(query)}` : ''}`}
                            className={statusParam === 'published' ? "text-[#1d2327] font-semibold" : "hover:underline"}
                        >
                            Publicados <span className="text-[#646970] font-normal">({counts.published})</span>
                        </Link>
                    </li>
                    <span className="text-[#c3c4c7]">|</span>
                    <li>
                        <Link
                            href={`/admin/noticias?status=draft${query ? `&q=${encodeURIComponent(query)}` : ''}`}
                            className={statusParam === 'draft' ? "text-[#1d2327] font-semibold" : "hover:underline"}
                        >
                            Rascunhos <span className="text-[#646970] font-normal">({counts.drafts})</span>
                        </Link>
                    </li>
                </ul>
                
                {/* Simple Pagination Controls */}
                <div className="flex items-center gap-2">
                    <span className="text-[#646970]">{total} itens</span>
                    <div className="flex items-center gap-1 ml-4">
                        <Link 
                            href={`/admin/noticias?page=${Math.max(1, currentPage - 1)}${statusParam !== 'all' ? `&status=${statusParam}` : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`}
                            className={`p-1 border border-[#c3c4c7] rounded-sm bg-white hover:bg-gray-50 transition-colors ${currentPage <= 1 ? 'opacity-50 pointer-events-none' : ''}`}
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </Link>
                        <span className="px-2 font-medium">{currentPage} de {totalPages || 1}</span>
                        <Link 
                            href={`/admin/noticias?page=${Math.min(totalPages, currentPage + 1)}${statusParam !== 'all' ? `&status=${statusParam}` : ''}${query ? `&q=${encodeURIComponent(query)}` : ''}`}
                            className={`p-1 border border-[#c3c4c7] rounded-sm bg-white hover:bg-gray-50 transition-colors ${currentPage >= totalPages ? 'opacity-50 pointer-events-none' : ''}`}
                        >
                            <ChevronRight className="w-4 h-4" />
                        </Link>
                    </div>
                </div>
            </div>

            {/* Mobile Cards List */}
            <div className="md:hidden space-y-3">
                {articles.map((article) => {
                    const isDraft = article.title.startsWith("[RASCUNHO]")
                    const isScheduled = !isDraft && new Date(article.date).getTime() > nowMs
                    const cleanTitle = isDraft ? article.title.replace("[RASCUNHO]", "").trim() : article.title

                    return (
                        <div key={article.id} className="bg-white border border-[#c3c4c7] rounded-sm shadow-sm p-3.5 space-y-3">
                            <div className="flex gap-3 items-start">
                                <Link href={`/admin/noticias/${article.id}/editar`} className="shrink-0">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={article.image}
                                        alt=""
                                        className="w-16 h-12 object-cover object-top rounded-sm border border-gray-200 bg-gray-100"
                                    />
                                </Link>
                                <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                        {isDraft ? (
                                            <span className="bg-gray-100 text-gray-700 text-[10px] font-bold px-2 py-0.5 rounded border border-gray-200 uppercase">
                                                Rascunho
                                            </span>
                                        ) : isScheduled ? (
                                            <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-200 uppercase">
                                                Agendado
                                            </span>
                                        ) : (
                                            <span className="bg-green-100 text-green-800 text-[10px] font-bold px-2 py-0.5 rounded border border-green-200 uppercase">
                                                Publicado
                                            </span>
                                        )}
                                        <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-[10px] font-semibold">
                                            {article.category}
                                        </span>
                                        {article.city && (
                                            <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-[10px] font-medium">
                                                {article.city}
                                            </span>
                                        )}
                                    </div>
                                    <Link
                                        href={`/admin/noticias/${article.id}/editar`}
                                        className="text-[#2271b1] font-bold text-[14px] leading-snug line-clamp-2 block"
                                    >
                                        {cleanTitle}
                                    </Link>
                                    <p className="text-[11px] text-[#646970] mt-1">
                                        {format(new Date(article.date), "dd/MM/yyyy", { locale: ptBR })} · {article.views || 0} views
                                    </p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-[#f0f0f1] text-[12px]">
                                <Link
                                    href={`/admin/noticias/${article.id}/editar`}
                                    className="px-2.5 py-1 bg-[#f6f7f7] border border-[#c3c4c7] rounded-sm text-[#2271b1] font-semibold"
                                >
                                    Editar
                                </Link>
                                {isDraft && (
                                    <div className="px-2.5 py-1 bg-green-50 border border-green-200 rounded-sm">
                                        <PublishDraftButton articleId={article.id} />
                                    </div>
                                )}
                                <Link
                                    href={`/noticia/${article.slug}`}
                                    target="_blank"
                                    className="px-2.5 py-1 bg-[#f6f7f7] border border-[#c3c4c7] rounded-sm text-[#3c434a]"
                                >
                                    Ver
                                </Link>
                                <div className="ml-auto">
                                    <DeletePostButton articleId={article.id} articleTitle={article.title} />
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>

            {/* Desktop Posts Table */}
            <div className="hidden md:block bg-white border border-[#c3c4c7] shadow-sm rounded-sm overflow-x-auto">
                <table className="w-full text-left text-[13px] text-[#3c434a]">
                    <thead>
                        <tr className="border-b border-[#c3c4c7] bg-[#f6f7f7]">
                            <th className="py-2 px-3 font-normal text-[#1d2327]">Título</th>
                            <th className="py-2 px-3 font-normal text-[#1d2327]">Autor</th>
                            <th className="py-2 px-3 font-normal text-[#1d2327]">Cidade</th>
                            <th className="py-2 px-3 font-normal text-[#1d2327]">Categoria</th>
                            <th className="py-2 px-3 font-normal text-[#1d2327] w-12 text-center">
                                <MessageSquare className="w-4 h-4 inline-block text-[#8c8f94]" />
                            </th>
                            <th className="py-2 px-3 font-normal text-[#1d2327]">Data</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f0f1]">
                        {articles.map((article) => (
                            <tr key={article.id} className="hover:bg-[#f6f7f7] group">
                                <td className="py-2.5 px-3 align-top">
                                    <div className="flex items-start gap-3">
                                        <Link href={`/admin/noticias/${article.id}/editar`} className="shrink-0 mt-0.5">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={article.image}
                                                alt=""
                                                className="w-12 h-8 object-cover object-top rounded-sm border border-gray-200 bg-gray-100"
                                            />
                                        </Link>
                                        <div className="flex flex-col min-w-0">
                                            <Link
                                                href={`/admin/noticias/${article.id}/editar`}
                                                className="text-[#2271b1] font-bold text-[14px] hover:underline block mb-1 line-clamp-2"
                                            >
                                                {article.title.startsWith("[RASCUNHO]") 
                                                    ? article.title.replace("[RASCUNHO]", "").trim() 
                                                    : article.title
                                                }
                                            </Link>
                                            <div className="opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity flex gap-2 text-[12px] font-normal">
                                                <Link href={`/admin/noticias/${article.id}/editar`} className="text-[#2271b1] hover:underline">
                                                    Editar
                                                </Link>
                                                {article.title.startsWith("[RASCUNHO]") && (
                                                    <>
                                                        {" | "}
                                                        <PublishDraftButton articleId={article.id} />
                                                    </>
                                                )}
                                                {" | "}
                                                <DeletePostButton articleId={article.id} articleTitle={article.title} />
                                                {" | "}
                                                <Link href={`/noticia/${article.slug}`} target="_blank" className="text-[#2271b1] hover:underline">
                                                    Ver no site
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                </td>
                                <td className="py-2 px-3 align-top text-[#646970]">{article.author}</td>
                                <td className="py-2 px-3 align-top text-[#3c434a] whitespace-nowrap">
                                    {article.city ? (
                                        <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-[11px] font-medium">
                                            {article.city}
                                        </span>
                                    ) : (
                                        <span className="text-gray-400 text-[11px]">—</span>
                                    )}
                                </td>
                                <td className="py-2 px-3 align-top">
                                    <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap">
                                        {article.category}
                                    </span>
                                </td>
                                <td className="py-2 px-3 align-top text-center text-[#646970]">{article.views || 0}</td>
                                <td className="py-2 px-3 align-top whitespace-nowrap">
                                    {article.title.startsWith("[RASCUNHO]") ? (
                                        <span className="bg-gray-100 text-gray-600 text-[10px] font-bold px-2 py-0.5 rounded block w-fit mb-0.5 border border-gray-200 uppercase">
                                            Rascunho
                                        </span>
                                    ) : new Date(article.date).getTime() > nowMs ? (
                                        <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded block w-fit mb-0.5 border border-amber-200 uppercase">
                                            Agendado
                                        </span>
                                    ) : (
                                        <span className="bg-green-100 text-green-800 text-[10px] font-bold px-2 py-0.5 rounded block w-fit mb-0.5 border border-green-200 uppercase">
                                            Publicado
                                        </span>
                                    )}
                                    <span className="text-[#646970]">
                                        {format(new Date(article.date), "dd/MM/yyyy", { locale: ptBR })}
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="text-[13px] text-[#3c434a] text-right">
                Exibindo {articles.length} de {total} notícias
            </div>
        </div>
    )
}
