"use client";

import { useEffect, useRef, useState } from "react";
import { RoomMotif } from "@/components/room-motif";
import { cn } from "@/lib/utils";
import type { MotifKey } from "@/content/catalog";

/**
 * Room photograph with a graceful fallback: if the image fails to load (or is
 * already broken on hydration), the original `RoomMotif` illustration fills
 * the same slot so layouts never show a broken-image glyph or collapse.
 */
export function RoomPhoto({
  src,
  alt,
  motif,
  className,
  motifClassName,
  loading,
  fallbackLabel,
  onFallback,
}: {
  src: string;
  alt: string;
  motif: MotifKey;
  className?: string;
  motifClassName?: string;
  loading?: "eager" | "lazy";
  fallbackLabel?: string;
  onFallback?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    if (image && image.complete && image.naturalWidth === 0) {
      setFailed(true);
      onFallback?.();
    }
  }, [src, onFallback]);

  if (failed) {
    return (
      <span role="img" aria-label={fallbackLabel ?? alt} className={cn("block", className)}>
        <RoomMotif motif={motif} className={motifClassName} />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imageRef}
      src={src}
      alt={alt}
      loading={loading}
      onError={() => {
        setFailed(true);
        onFallback?.();
      }}
      className={className}
    />
  );
}
