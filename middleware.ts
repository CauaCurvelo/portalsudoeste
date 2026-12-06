import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { ADMIN_COOKIE_NAME, verifyAdminToken } from "@/lib/auth"

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl

    // Protect admin routes (except login)
    if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
        const authToken = request.cookies.get(ADMIN_COOKIE_NAME)?.value
        const isValid = await verifyAdminToken(authToken)

        if (!isValid) {
            const loginUrl = new URL("/admin/login", request.url)
            return NextResponse.redirect(loginUrl)
        }
    }

    return NextResponse.next()
}

export const config = {
    matcher: ["/admin/:path*"],
}
