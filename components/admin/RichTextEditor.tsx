"use client"

import React, { useEffect, useRef, useState } from "react"
import { Bold, Italic, Heading2, List, Quote, Link as LinkIcon, Youtube, Code } from "lucide-react"
import { useAdminDialog } from "@/components/admin/AdminDialogProvider"

interface RichTextEditorProps {
    name?: string
    value: string
    onChange: (value: string) => void
    placeholder?: string
    minHeight?: number
}

export function RichTextEditor({
    name = "content",
    value,
    onChange,
    placeholder = "Escreva ou cole o conteúdo da notícia aqui...",
    minHeight = 360,
}: RichTextEditorProps) {
    const editorRef = useRef<HTMLDivElement>(null)
    const [htmlMode, setHtmlMode] = useState(false)
    const [linkPromptOpen, setLinkPromptOpen] = useState(false)
    const [youtubePromptOpen, setYoutubePromptOpen] = useState(false)
    const [inputUrl, setInputUrl] = useState("")
    const { notify } = useAdminDialog()

    // Sincroniza quando o valor muda externamente (ex: Formatar com IA)
    useEffect(() => {
        if (!htmlMode && editorRef.current && editorRef.current.innerHTML !== value) {
            editorRef.current.innerHTML = value || ""
        }
    }, [value, htmlMode])

    function exec(command: string, commandValue?: string) {
        if (htmlMode) return
        editorRef.current?.focus()
        document.execCommand(command, false, commandValue)
        if (editorRef.current) {
            onChange(editorRef.current.innerHTML)
        }
    }

    function insertLink() {
        if (!inputUrl.trim()) return
        const safeUrl = inputUrl.trim().startsWith("http") ? inputUrl.trim() : `https://${inputUrl.trim()}`
        exec("createLink", safeUrl)
        setInputUrl("")
        setLinkPromptOpen(false)
    }

    function insertYoutube() {
        const raw = inputUrl.trim()
        const match = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
        if (!match) {
            notify("URL do YouTube inválida.", "error")
            return
        }
        const embedHtml = `<p><iframe width="560" height="315" src="https://www.youtube.com/embed/${match[1]}" frameborder="0" allowfullscreen></iframe></p>`
        exec("insertHTML", embedHtml)
        setInputUrl("")
        setYoutubePromptOpen(false)
    }

    return (
        <div className="border border-[#c3c4c7] rounded-sm bg-white overflow-hidden">
            <input type="hidden" name={name} value={value} />

            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1 px-2.5 py-2 bg-[#f6f7f7] border-b border-[#c3c4c7]">
                <div className="flex flex-wrap items-center gap-1">
                    <button
                        type="button"
                        onClick={() => exec("bold")}
                        disabled={htmlMode}
                        title="Negrito"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <Bold className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => exec("italic")}
                        disabled={htmlMode}
                        title="Itálico"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <Italic className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => exec("formatBlock", "h2")}
                        disabled={htmlMode}
                        title="Subtítulo (H2)"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <Heading2 className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => exec("insertUnorderedList")}
                        disabled={htmlMode}
                        title="Lista"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <List className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => exec("formatBlock", "blockquote")}
                        disabled={htmlMode}
                        title="Citação"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <Quote className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setYoutubePromptOpen(false)
                            setLinkPromptOpen((v) => !v)
                        }}
                        disabled={htmlMode}
                        title="Inserir Link"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <LinkIcon className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setLinkPromptOpen(false)
                            setYoutubePromptOpen((v) => !v)
                        }}
                        disabled={htmlMode}
                        title="Incorporar Vídeo do YouTube"
                        className="p-1.5 rounded-sm text-[#3c434a] hover:bg-gray-200 disabled:opacity-40"
                    >
                        <Youtube className="w-4 h-4" />
                    </button>
                </div>

                <button
                    type="button"
                    onClick={() => setHtmlMode((v) => !v)}
                    className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-sm border transition-colors ${
                        htmlMode
                            ? "bg-[#0F1442] text-white border-[#0F1442]"
                            : "bg-white text-[#3c434a] border-[#c3c4c7] hover:bg-gray-100"
                    }`}
                >
                    <Code className="w-3.5 h-3.5" />
                    {htmlMode ? "Modo Visual" : "HTML"}
                </button>
            </div>

            {(linkPromptOpen || youtubePromptOpen) && (
                <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 border-b border-blue-200">
                    <input
                        type="url"
                        value={inputUrl}
                        onChange={(e) => setInputUrl(e.target.value)}
                        placeholder={youtubePromptOpen ? "Cole o link do vídeo do YouTube..." : "Cole a URL do link (https://...)"}
                        className="flex-1 text-[13px] px-2.5 py-1 border border-[#8c8f94] rounded-sm bg-white outline-none focus:border-[#2271b1]"
                    />
                    <button
                        type="button"
                        onClick={youtubePromptOpen ? insertYoutube : insertLink}
                        className="px-3 py-1 text-[12px] font-semibold bg-[#2271b1] text-white rounded-sm hover:bg-[#135e96]"
                    >
                        Inserir
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setLinkPromptOpen(false)
                            setYoutubePromptOpen(false)
                            setInputUrl("")
                        }}
                        className="px-2 py-1 text-[12px] text-gray-600 hover:text-gray-900"
                    >
                        Cancelar
                    </button>
                </div>
            )}

            {htmlMode ? (
                <textarea
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    style={{ minHeight }}
                    className="w-full p-4 font-mono text-[13px] text-[#1d2327] outline-none resize-y"
                />
            ) : (
                <div
                    ref={editorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => onChange(e.currentTarget.innerHTML)}
                    data-placeholder={placeholder}
                    style={{ minHeight }}
                    className="article-body p-4 text-[15px] text-[#1d2327] outline-none focus:bg-white empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400"
                />
            )}
        </div>
    )
}
