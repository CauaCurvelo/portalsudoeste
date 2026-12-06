import { cookies } from "next/headers"

export const ADMIN_COOKIE_NAME = "admin-auth"
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 // 24 horas

function getAuthSecret(): string {
    const secret =
        process.env.AUTH_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.ADMIN_PASSWORD

    if (!secret) {
        throw new Error("Nenhuma chave secreta configurada para assinar sessões admin.")
    }
    return secret
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
    const encoder = new TextEncoder()
    return crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
    )
}

function toHex(buffer: ArrayBuffer): string {
    return Array.from(new Uint8Array(buffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
}

function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false
    let diff = 0
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
    }
    return diff === 0
}

export async function createAdminToken(username: string): Promise<string> {
    const exp = Date.now() + SESSION_DURATION_MS
    const payload = btoa(JSON.stringify({ sub: username, exp }))
    const key = await importHmacKey(getAuthSecret())
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
    return `${payload}.${toHex(sig)}`
}

export async function verifyAdminToken(token?: string | null): Promise<boolean> {
    if (!token) return false
    const parts = token.split(".")
    if (parts.length !== 2) return false

    const [payload, signature] = parts
    if (!payload || !signature) return false

    try {
        const key = await importHmacKey(getAuthSecret())
        const expectedSig = toHex(
            await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
        )
        if (!timingSafeEqual(signature, expectedSig)) return false

        const parsed = JSON.parse(atob(payload)) as { sub?: string; exp?: number }
        if (!parsed.exp || Date.now() > parsed.exp) return false

        return true
    } catch {
        return false
    }
}

export async function isAdminAuthenticated(): Promise<boolean> {
    const cookieStore = await cookies()
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value
    return verifyAdminToken(token)
}
