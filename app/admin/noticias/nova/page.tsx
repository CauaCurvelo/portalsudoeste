"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ChevronUp, ImageIcon, X, CheckCircle, AlertCircle, Loader2, Sparkles, Instagram } from "lucide-react"
import { SITE_CONFIG } from "@/lib/constants"
import { createPostAction, formatArticleWithAiAction, importFromInstagramUrlAction } from "@/lib/actions/posts"
import { ImageCropperModal } from "@/components/admin/ImageCropperModal"
import { RichTextEditor } from "@/components/admin/RichTextEditor"
import { useAdminDialog } from "@/components/admin/AdminDialogProvider"

export default function NewArticlePage() {
    const router = useRouter()
    const { notify } = useAdminDialog()
    const [loading, setLoading] = React.useState(false)
    const [imageUrl, setImageUrl] = React.useState("")
    const [imageUploading, setImageUploading] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const [success, setSuccess] = React.useState(false)
    const [cropperSrc, setCropperSrc] = React.useState<string | null>(null)
    const [selectedFileName, setSelectedFileName] = React.useState<string>("")
    const [title, setTitle] = React.useState("")
    const [content, setContent] = React.useState("")
    const [summary, setSummary] = React.useState("")
    const [tags, setTags] = React.useState("")
    const [category, setCategory] = React.useState(SITE_CONFIG.categories[0])
    const [city, setCity] = React.useState("")
    const [formattingAi, setFormattingAi] = React.useState(false)
    const [instagramUrl, setInstagramUrl] = React.useState("")
    const [importingIg, setImportingIg] = React.useState(false)
    const formRef = React.useRef<HTMLFormElement>(null)

    async function handleImportInstagram() {
        if (!instagramUrl.trim()) {
            notify("Cole o link do post do Instagram primeiro.", "info")
            return
        }
        setImportingIg(true)
        try {
            const res = await importFromInstagramUrlAction(instagramUrl)
            if (res.error) {
                notify(res.error, "error")
            } else if (res.data) {
                setTitle(res.data.title)
                setSummary(res.data.summary)
                setContent(res.data.content)
                setTags(res.data.tags)
                if (res.data.imageUrl) setImageUrl(res.data.imageUrl)
                if (SITE_CONFIG.categories.includes(res.data.category)) {
                    setCategory(res.data.category)
                }
                if (SITE_CONFIG.cities.includes(res.data.city)) {
                    setCity(res.data.city)
                }
                notify("Post importado do Instagram com IA!", "success")
                setInstagramUrl("")
            }
        } finally {
            setImportingIg(false)
        }
    }

    async function handleFormatWithAi() {
        const raw = content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
        if (raw.length < 40) {
            notify("Cole primeiro o texto bruto ou release no editor de conteúdo.", "info")
            return
        }
        setFormattingAi(true)
        try {
            const res = await formatArticleWithAiAction(raw)
            if (res.error) {
                notify(res.error, "error")
            } else if (res.data) {
                if (!title.trim()) setTitle(res.data.title)
                else setTitle(res.data.title)
                setSummary(res.data.summary)
                setContent(res.data.content)
                setTags(res.data.tags)
                if (SITE_CONFIG.categories.includes(res.data.category)) {
                    setCategory(res.data.category)
                }
                if (SITE_CONFIG.cities.includes(res.data.city)) {
                    setCity(res.data.city)
                }
                notify("Matéria estruturada com IA!", "success")
            }
        } finally {
            setFormattingAi(false)
        }
    }

    async function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0]
        if (!file) return

        const MAX_SIZE = 10 * 1024 * 1024 // Allow up to 10MB raw image for cropping client-side
        if (file.size > MAX_SIZE) {
            notify("A imagem selecionada é muito grande (máximo 10MB).", "error")
            return
        }

        setSelectedFileName(file.name)
        const objectUrl = URL.createObjectURL(file)
        setCropperSrc(objectUrl)
    }

    async function handleCroppedImage(blob: Blob) {
        setCropperSrc(null)
        setImageUploading(true)

        const croppedFile = new File([blob], selectedFileName || "imagem.jpg", { type: "image/jpeg" })

        // Check if cropped size fits (should be under 4MB)
        if (croppedFile.size > 4 * 1024 * 1024) {
            notify("O arquivo cortado excedeu 4MB. Tente diminuir o zoom ou use outra imagem.", "error")
            setImageUploading(false)
            return
        }

        const fd = new FormData()
        fd.append("file", croppedFile)

        try {
            const res = await fetch("/api/upload", { method: "POST", body: fd })
            const json = await res.json()
            if (json.url) {
                setImageUrl(json.url)
            } else {
                notify("Erro no upload: " + (json.error || "desconhecido"), "error")
            }
        } catch {
            notify("Erro ao conectar com o servidor de upload. A imagem pode ser grande demais para o servidor.", "error")
        } finally {
            setImageUploading(false)
        }
    }

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setLoading(true)
        setError(null)

        const formData = new FormData(e.currentTarget)
        if (imageUrl) formData.set("image_url", imageUrl)

        const result = await createPostAction(formData)

        if (result?.error) {
            setError(result.error)
            setLoading(false)
        }
        // On success, createPostAction redirects — no need to handle here
    }

    return (
        <div className="space-y-4 pb-20">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h1 className="text-[23px] text-[#1d2327] font-normal font-sans">Adicionar novo post</h1>
                <button
                    type="button"
                    onClick={handleFormatWithAi}
                    disabled={formattingAi}
                    className="flex items-center gap-1.5 bg-[#0F1442] text-white px-3.5 py-1.5 text-[13px] font-semibold rounded-sm hover:bg-[#212C7D] transition-colors disabled:opacity-50"
                >
                    {formattingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {formattingAi ? "Formatando com IA..." : "Formatar texto com IA"}
                </button>
            </div>

            {error && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 p-4 rounded-sm text-sm">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {error}
                </div>
            )}

            {/* Importar direto de um link do Instagram */}
            <div className="bg-white border border-[#c3c4c7] shadow-sm p-3 rounded-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="flex items-center gap-2 flex-1">
                    <Instagram className="w-4 h-4 text-[#E1306C] shrink-0" />
                    <input
                        type="url"
                        value={instagramUrl}
                        onChange={(e) => setInstagramUrl(e.target.value)}
                        placeholder="Cole o link do post do Instagram (ex: https://www.instagram.com/p/...)"
                        className="w-full text-[13px] px-2.5 py-1.5 border border-[#c3c4c7] rounded-sm outline-none focus:border-[#2271b1]"
                    />
                </div>
                <button
                    type="button"
                    onClick={handleImportInstagram}
                    disabled={importingIg}
                    className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-[#E1306C] to-[#C13584] text-white px-4 py-1.5 text-[13px] font-semibold rounded-sm hover:opacity-90 transition-opacity disabled:opacity-50 shrink-0"
                >
                    {importingIg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Instagram className="w-3.5 h-3.5" />}
                    {importingIg ? "Importando..." : "Puxar do Instagram (IA)"}
                </button>
            </div>

            <form ref={formRef} onSubmit={handleSubmit}>
                <div className="flex flex-col lg:flex-row gap-5">
                    {/* Main Content Area */}
                    <div className="flex-1 space-y-4">
                        <div>
                            <input
                                type="text"
                                name="title"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Adicionar título"
                                required
                                className="w-full text-[20px] p-2 border border-[#c3c4c7] rounded-sm focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] outline-none placeholder:text-[#8c8f94]"
                            />
                        </div>

                        <RichTextEditor
                            name="content"
                            value={content}
                            onChange={setContent}
                            minHeight={380}
                        />

                        <div className="bg-white border border-[#c3c4c7] shadow-sm">
                            <div className="border-b border-[#c3c4c7] px-3 py-2 flex justify-between items-center bg-[#f6f7f7]">
                                <h3 className="font-semibold text-[14px] text-[#1d2327]">Resumo (Linha de Apoio)</h3>
                                <ChevronUp className="w-4 h-4 text-[#a7aaad]" />
                            </div>
                            <div className="p-3">
                                <textarea
                                    name="summary"
                                    value={summary}
                                    onChange={(e) => setSummary(e.target.value)}
                                    rows={3}
                                    placeholder="Um breve resumo da notícia para exibição nos cards..."
                                    className="w-full border border-[#8c8f94] p-2 text-[13px] focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] outline-none"
                                />
                                <p className="text-[12px] text-[#646970] mt-1">Resumos são exibidos nos cards de notícia na página inicial.</p>
                            </div>
                        </div>

                        <div className="bg-white border border-[#c3c4c7] shadow-sm">
                            <div className="border-b border-[#c3c4c7] px-3 py-2 flex justify-between items-center bg-[#f6f7f7]">
                                <h3 className="font-semibold text-[14px] text-[#1d2327]">Tags (palavras-chave)</h3>
                                <ChevronUp className="w-4 h-4 text-[#a7aaad]" />
                            </div>
                            <div className="p-3">
                                <input
                                    type="text"
                                    name="tags"
                                    value={tags}
                                    onChange={(e) => setTags(e.target.value)}
                                    placeholder="política, poções, eleições (separadas por vírgula)"
                                    className="w-full border border-[#8c8f94] p-2 text-[13px] focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] outline-none"
                                />
                                <p className="text-[12px] text-[#646970] mt-1">Separe as tags por vírgula. Importante para SEO.</p>
                            </div>
                        </div>
                    </div>

                    {/* Right Sidebar */}
                    <div className="w-full lg:w-[280px] shrink-0 space-y-4">
                        {/* Publicar Metabox */}
                        <div className="bg-white border border-[#c3c4c7] shadow-sm">
                            <div className="border-b border-[#c3c4c7] px-3 py-2 flex justify-between items-center bg-[#f6f7f7]">
                                <h3 className="font-semibold text-[14px] text-[#1d2327]">Publicar</h3>
                                <ChevronUp className="w-4 h-4 text-[#a7aaad]" />
                            </div>
                            <div className="p-3 border-b border-[#c3c4c7] space-y-3 text-[13px] text-[#3c434a]">
                                <div>
                                    <label className="block font-semibold mb-1">Status</label>
                                    <select 
                                        name="status"
                                        className="w-full border border-[#8c8f94] p-1 focus:border-[#2271b1] outline-none rounded-sm bg-white"
                                    >
                                        <option value="published">Publicado</option>
                                        <option value="draft">Rascunho</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-semibold mb-1">Agendar / Data</label>
                                    <input
                                        type="datetime-local"
                                        name="date"
                                        className="w-full border border-[#8c8f94] p-1 focus:border-[#2271b1] outline-none rounded-sm bg-white"
                                    />
                                    <p className="text-[11px] text-[#646970] mt-0.5">Opcional. Data futura agenda a publicação.</p>
                                </div>
                                <div className="flex items-center gap-2 pt-1 border-t border-[#f0f0f1] mt-2 pt-2">
                                    <input type="checkbox" name="featured" id="featured" className="border-[#8c8f94] w-4 h-4" />
                                    <label htmlFor="featured" className="font-semibold cursor-pointer">Destaque na página inicial</label>
                                </div>
                            </div>
                            <div className="bg-[#f6f7f7] p-3 flex items-center justify-end">
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="bg-[#2271b1] text-white px-4 py-1.5 rounded-sm hover:bg-[#135e96] border border-[#2271b1] text-[13px] font-semibold flex items-center gap-2 disabled:opacity-60"
                                >
                                    {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    {loading ? "Publicando..." : "Publicar"}
                                </button>
                            </div>
                        </div>

                        {/* Categoria */}
                        <div className="bg-white border border-[#c3c4c7] shadow-sm">
                            <div className="border-b border-[#c3c4c7] px-3 py-2 flex justify-between items-center bg-[#f6f7f7]">
                                <h3 className="font-semibold text-[14px] text-[#1d2327]">Categoria</h3>
                                <ChevronUp className="w-4 h-4 text-[#a7aaad]" />
                            </div>
                            <div className="p-3 text-[13px]">
                                <select
                                    name="category"
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="w-full border border-[#8c8f94] p-1.5 focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] outline-none"
                                >
                                    {SITE_CONFIG.categories.map(cat => (
                                        <option key={cat} value={cat}>{cat}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Cidades */}
                        <div className="bg-white border border-[#c3c4c7] shadow-sm">
                            <div className="border-b border-[#c3c4c7] px-3 py-2 flex justify-between items-center bg-[#f6f7f7]">
                                <h3 className="font-semibold text-[14px] text-[#1d2327]">Cidade (Região)</h3>
                                <ChevronUp className="w-4 h-4 text-[#a7aaad]" />
                            </div>
                            <div className="p-3 text-[13px]">
                                <select
                                    name="city"
                                    value={city}
                                    onChange={(e) => setCity(e.target.value)}
                                    className="w-full border border-[#8c8f94] p-1.5 focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] outline-none"
                                >
                                    <option value="">Sem cidade específica</option>
                                    {SITE_CONFIG.cities.map(city => (
                                        <option key={city} value={city}>{city}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Imagem Destacada */}
                        <div className="bg-white border border-[#c3c4c7] shadow-sm">
                            <div className="border-b border-[#c3c4c7] px-3 py-2 flex justify-between items-center bg-[#f6f7f7]">
                                <h3 className="font-semibold text-[14px] text-[#1d2327]">Imagem Destacada</h3>
                                <ChevronUp className="w-4 h-4 text-[#a7aaad]" />
                            </div>
                            <div className="p-3 text-[13px] space-y-3">
                                {imageUrl ? (
                                    <div className="relative">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={imageUrl} alt="Preview" className="w-full aspect-video object-cover rounded border border-gray-200" />
                                        <button
                                            type="button"
                                            onClick={() => setImageUrl("")}
                                            className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full hover:bg-red-600"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="border-2 border-dashed border-gray-200 rounded p-4 text-center">
                                        <ImageIcon className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                                        <p className="text-gray-400 text-[11px] mb-2">Nenhuma imagem selecionada</p>
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <label className="cursor-pointer flex items-center justify-center gap-2 border border-[#2271b1] text-[#2271b1] px-3 py-1.5 rounded-sm hover:bg-blue-50 transition-colors text-[12px] font-semibold">
                                        {imageUploading ? (
                                            <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Enviando...</>
                                        ) : (
                                            <><ImageIcon className="w-3.5 h-3.5" /> {imageUrl ? "Trocar imagem" : "Enviar imagem"}</>
                                        )}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={handleImageSelect}
                                            disabled={imageUploading}
                                        />
                                    </label>

                                    <div>
                                        <p className="text-[11px] text-gray-400 mb-1">Ou cole a URL da imagem:</p>
                                        <input
                                            type="url"
                                            value={imageUrl}
                                            onChange={(e) => setImageUrl(e.target.value)}
                                            placeholder="https://..."
                                            className="w-full border border-[#8c8f94] p-1.5 text-[12px] focus:border-[#2271b1] outline-none rounded-sm"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </form>

            {cropperSrc && (
                <ImageCropperModal
                    imageSrc={cropperSrc}
                    onClose={() => setCropperSrc(null)}
                    onCrop={handleCroppedImage}
                />
            )}
        </div>
    )
}
