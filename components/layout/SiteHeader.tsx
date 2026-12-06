"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"

export function SiteHeader() {
    const pathname = usePathname()
    const isArticlePage = pathname?.startsWith('/noticia/')

    return (
        <section
            className={
                isArticlePage
                    ? "w-full absolute top-0 left-0 right-0 z-30 bg-transparent py-3 sm:py-4 pointer-events-none"
                    : "w-full bg-white py-3 sm:py-4 border-b border-gray-100 transition-colors duration-300"
            }
        >
            <div className="portal-container flex flex-col items-center justify-center text-center">
                <Link href="/" className="block w-full max-w-[420px] pointer-events-auto">
                    <div className="relative h-[56px] sm:h-[76px] md:h-[96px] w-full overflow-hidden">
                        <Image
                            src="/images/logo.png"
                            alt="Portal do Sudoeste"
                            fill
                            sizes="(max-width: 640px) 90vw, 420px"
                            className="object-contain transition-transform duration-500 ease-out hover:scale-105 drop-shadow-md"
                            priority
                        />
                    </div>
                </Link>
            </div>
        </section>
    )
}

