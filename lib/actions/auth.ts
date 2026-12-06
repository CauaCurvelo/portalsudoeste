"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { ADMIN_COOKIE_NAME, createAdminToken } from "@/lib/auth"

export async function loginAction(formData: FormData) {
    const username = formData.get("username") as string
    const password = formData.get("password") as string

    // In production, validate against a real database
    const validUsername = process.env.ADMIN_USERNAME
    const validPassword = process.env.ADMIN_PASSWORD

    if (!validUsername || !validPassword) {
        console.error("ADMIN_USERNAME or ADMIN_PASSWORD environment variables are not set.")
        return { error: "Erro de configuração: defina as variáveis de ambiente ADMIN_USERNAME e ADMIN_PASSWORD nas configurações do projeto na Vercel." }
    }

    if (username === validUsername && password === validPassword) {
        const token = await createAdminToken(username)
        const cookieStore = await cookies()
        cookieStore.set(ADMIN_COOKIE_NAME, token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 60 * 60 * 24, // 24 hours
            path: "/",
        })
        redirect("/admin")
    }

    return { error: "Credenciais inválidas. Verifique seu usuário e senha." }
}

export async function logoutAction() {
    const cookieStore = await cookies()
    cookieStore.delete(ADMIN_COOKIE_NAME)
    redirect("/admin/login")
}
