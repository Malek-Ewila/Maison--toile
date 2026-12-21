import { StarMark } from "@/components/brand-mark";
import { RoomMotif } from "@/components/room-motif";
import { RoomPhoto } from "@/components/storefront/room-photo";
import { cn } from "@/lib/utils";
import type { MotifKey } from "@/content/catalog";
import type { StorefrontPhoto } from "@/modules/storefront/catalog";

export function RoomGallery({
  name,
  motif,
  photos,
  className,
}: {
  name: string;
  motif: MotifKey;
  photos: StorefrontPhoto[];
  className?: string;
}) {
  if (photos.length === 0) {
    return (
      <div className={cn("grid gap-3 sm:grid-cols-[1.55fr_1fr]", className)}>
        <figure className="relative aspect-[4/5] overflow-hidden rounded-t-[7rem] rounded-b-2xl border border-brass/25 bg-deep-sea sm:row-span-2 sm:aspect-auto sm:min-h-[30rem]">
          <div className="absolute inset-0">
            <RoomMotif motif={motif} />
          </div>
          <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink via-ink/70 to-transparent px-6 pb-5 pt-20 font-sans text-[0.625rem] font-medium uppercase tracking-[0.18em] text-paper/75">
            Original illustration · {name}
          </figcaption>
        </figure>

        <figure className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-brass/25 bg-deep-sea">
          <div className="absolute inset-0">
            <RoomMotif motif={motif} className="scale-125" />
          </div>
        </figure>

        <div className="flex min-h-40 flex-col justify-between rounded-2xl border border-brass/30 bg-paper-deep p-5">
          <StarMark className="h-6 w-6 text-terracotta" />
          <p className="mt-4 font-serif text-[0.95rem] leading-[1.62] text-ink/70">
            Photography for this room is being prepared. The plates show the architectural
            mood of the {name}.
          </p>
        </div>
      </div>
    );
  }

  const [lead, ...rest] = photos;

  return (
    <div className={cn("grid gap-3", className)}>
      <figure className="overflow-hidden rounded-t-[7rem] rounded-b-2xl border border-brass/25 bg-paper-deep">
        <RoomPhoto
          src={lead.url}
          alt={lead.altText}
          motif={motif}
          fallbackLabel={`Illustration of the ${name}`}
          className="aspect-[4/3] w-full object-cover"
        />
      </figure>

      {rest.length > 0 ? (
        <div className="grid grid-cols-2 gap-3">
          {rest.slice(0, 4).map((photo) => (
            <figure
              key={photo.id}
              className="overflow-hidden rounded-2xl border border-brass/25 bg-paper-deep"
            >
              <RoomPhoto
                src={photo.url}
                alt={photo.altText}
                motif={motif}
                loading="lazy"
                fallbackLabel={`Illustration of the ${name}`}
                className="aspect-[4/3] w-full object-cover"
              />
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
}
