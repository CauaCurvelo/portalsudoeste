"use client"

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react"

interface ConfirmOptions {
    title?: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    variant?: "danger" | "primary"
}

interface ToastItem {
    id: number
    type: "error" | "success" | "info"
    message: string
}

interface AdminDialogContextValue {
    confirmDialog: (options: ConfirmOptions) => Promise<boolean>
    notify: (message: string, type?: "error" | "success" | "info") => void
}

const AdminDialogContext = createContext<AdminDialogContextValue | null>(null)

export function useAdminDialog() {
    const ctx = useContext(AdminDialogContext)
    if (!ctx) {
        throw new Error("useAdminDialog deve ser usado dentro de AdminDialogProvider")
    }
    return ctx
}

export function AdminDialogProvider({ children }: { children: React.ReactNode }) {
    const [confirmState, setConfirmState] = useState<(ConfirmOptions & { open: boolean }) | null>(null)
    const [toasts, setToasts] = useState<ToastItem[]>([])
    const resolverRef = useRef<((value: boolean) => void) | null>(null)

    const closeConfirm = useCallback((result: boolean) => {
        setConfirmState(null)
        if (resolverRef.current) {
            resolverRef.current(result)
            resolverRef.current = null
        }
    }, [])

    const confirmDialog = useCallback((options: ConfirmOptions) => {
        return new Promise<boolean>((resolve) => {
            resolverRef.current = resolve
            setConfirmState({ ...options, open: true })
        })
    }, [])

    const notify = useCallback((message: string, type: "error" | "success" | "info" = "error") => {
        const id = Date.now() + Math.random()
        setToasts((prev) => [...prev, { id, type, message }])
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id))
        }, 5000)
    }, [])

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape" && confirmState?.open) {
                closeConfirm(false)
            }
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [confirmState, closeConfirm])

    return (
        <AdminDialogContext.Provider value={{ confirmDialog, notify }}>
            {children}

            {/* Modal de Confirmação do Site */}
            {confirmState?.open && (
                <div
                    className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
                    onClick={() => closeConfirm(false)}
                >
                    <div
                        className="bg-white w-full max-w-md rounded-sm shadow-2xl border border-gray-200 overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0F1442] text-white">
                            <div className="flex items-center gap-2.5">
                                <AlertTriangle className="w-4 h-4 text-[#D71920] shrink-0" />
                                <h3 className="text-sm font-bold tracking-wide">
                                    {confirmState.title || "Confirmar ação"}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => closeConfirm(false)}
                                className="text-white/70 hover:text-white transition-colors"
                                aria-label="Fechar"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 text-[14px] text-[#3c434a] leading-relaxed">
                            {confirmState.message}
                        </div>

                        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-[#f6f7f7] border-t border-gray-200">
                            <button
                                type="button"
                                onClick={() => closeConfirm(false)}
                                className="px-4 py-1.5 text-[13px] font-medium text-[#3c434a] bg-white border border-[#c3c4c7] rounded-sm hover:bg-gray-100 transition-colors"
                            >
                                {confirmState.cancelLabel || "Cancelar"}
                            </button>
                            <button
                                type="button"
                                onClick={() => closeConfirm(true)}
                                className={`px-4 py-1.5 text-[13px] font-semibold text-white rounded-sm transition-colors ${
                                    confirmState.variant === "primary"
                                        ? "bg-[#2271b1] hover:bg-[#135e96]"
                                        : "bg-[#D71920] hover:bg-[#b8141a]"
                                }`}
                            >
                                {confirmState.confirmLabel || "Confirmar"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toasts de Aviso do Site */}
            {toasts.length > 0 && (
                <div className="fixed bottom-5 right-5 z-[10001] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
                    {toasts.map((toast) => (
                        <div
                            key={toast.id}
                            className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-sm shadow-lg border text-[13px] bg-white ${
                                toast.type === "error"
                                    ? "border-red-300 text-red-800"
                                    : toast.type === "success"
                                      ? "border-green-300 text-green-800"
                                      : "border-blue-300 text-blue-800"
                            }`}
                        >
                            {toast.type === "error" && <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />}
                            {toast.type === "success" && <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />}
                            {toast.type === "info" && <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />}
                            <span className="flex-1 leading-snug">{toast.message}</span>
                            <button
                                type="button"
                                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                                className="text-gray-400 hover:text-gray-700"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </AdminDialogContext.Provider>
    )
}
