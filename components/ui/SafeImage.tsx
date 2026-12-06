"use client"

import React, { useState } from "react"
import Image, { ImageProps } from "next/image"

interface SafeImageProps extends Omit<ImageProps, "onError"> {
    fallbackSrc?: string
}

export function SafeImage({
    src,
    alt,
    fallbackSrc = "/images/logo.png",
    className = "",
    ...props
}: SafeImageProps) {
    const [failed, setFailed] = useState(false)

    const effectiveSrc = failed || !src ? fallbackSrc : src
    const effectiveClassName = failed
        ? `${className} !object-contain bg-[#0F1442]/10 p-4`
        : className

    return (
        <Image
            {...props}
            src={effectiveSrc}
            alt={alt}
            className={effectiveClassName}
            onError={() => {
                if (!failed) setFailed(true)
            }}
        />
    )
}
