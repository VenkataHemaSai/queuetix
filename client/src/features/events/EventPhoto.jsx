import { useState } from "react";

const categoriesWithArt = new Set([
  "movies",
  "music",
  "sports",
  "comedy",
  "festivals",
  "conferences",
  "workshops",
  "travel",
]);
export function CategoryArtwork({ category }) {
  const src = categoriesWithArt.has(category)
    ? "/images/categories/" + category + ".webp"
    : "/workspace-ticket.svg";
  return (
    <span
      className="qt-category-art"
      data-symbol={src.endsWith(".svg") || undefined}
      style={{ backgroundImage: "url(" + src + ")" }}
    >
      <small>Category artwork</small>
    </span>
  );
}

function transformed(url, width) {
  try {
    const source = new URL(url);
    if (
      source.origin !== "https://res.cloudinary.com" ||
      !/^\/[^/]+\/image\/upload\/v\d+\/queuetix\/events\//.test(source.pathname)
    )
      return;
    source.pathname = source.pathname.replace(
      "/image/upload/",
      "/image/upload/f_auto,q_auto,c_limit,w_" + width + "/",
    );
    return source.href;
  } catch {
    return;
  }
}

export function EventPhoto({
  photo,
  sizes,
  fallback,
  className,
  children,
  priority = false,
}) {
  const [failed, setFailed] = useState(null);
  const max = Math.min(photo?.width ?? 0, 1440);
  const widths = [320, 640, 960].filter((width) => width < max).concat(max);
  const src = photo && transformed(photo.url, Math.min(max, 640));
  if (!src || failed === photo.url) return fallback ?? null;
  return (
    <>
      <img
        className={className}
        src={src}
        srcSet={widths
          .map((width) => transformed(photo.url, width) + " " + width + "w")
          .join(", ")}
        sizes={sizes}
        width={photo.width}
        height={photo.height}
        alt={photo.alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        onError={() => setFailed(photo.url)}
      />
      {children}
    </>
  );
}
