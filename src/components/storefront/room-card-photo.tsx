"use client";

import { useCallback, useState } from "react";
import { RoomPhoto } from "@/components/storefront/room-photo";
import type { MotifKey } from "@/content/catalog";

/**
 * Lead photo for a room card. Keeps the "Room" / "Illustration" badge in sync
 * when the photograph fails to load and the motif fallback takes over.
 */
export function RoomCardPhoto({
  src,
  alt,
  motif,
  roomName,
}: {
  src: string;
  alt: string;
  motif: MotifKey;
  roomName: string;
}) {
  const [failed, setFailed] = useState(false);
  const handleFallback = useCallback(() => setFailed(true), []);

  return (
    <>
      <RoomPhoto
        src={src}
        alt={alt}
        motif={motif}
        fallbackLabel={`Illustration of the ${roomName}`}
        onFallback={handleFallback}
        className="h-full w-full object-cover transition-transform duration-500 ease-editorial group-hover:scale-[1.03]"
        motifClassName="transition-transform duration-500 ease-editorial group-hover:scale-[1.03]"
      />
      <span className="absolute left-4 top-4 rounded-full border border-paper/25 bg-deep-sea/80 px-3 py-1 font-sans text-[0.5625rem] font-medium uppercase tracking-[0.18em] text-paper/85">
        {failed ? "Illustration" : "Room"}
      </span>
    </>
  );
}
