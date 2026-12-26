import { useState } from "react";
import type { MediaAsset } from "../../shared/types";
import { AtlasFallback } from "./AtlasFallback";

interface Props {
  asset: MediaAsset | null | undefined;
  /** Use the small rendition at every width (thumbnails). */
  small?: boolean;
  eager?: boolean;
  /** Set to "" when the surrounding control already names the picture. */
  alt?: string;
}

/** Fills its parent. The parent decides the frame, so nothing shifts on load. */
export function Photo({ asset, small, eager, alt }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!asset || failed === asset.src) {
    return <AtlasFallback label={(alt ?? asset?.alt) || undefined} />;
  }
  const image = (
    <img
      className="photo"
      src={small ? asset.srcSmall : asset.src}
      alt={alt ?? asset.alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      style={{ objectPosition: asset.focal ?? "50% 50%" }}
      onError={() => setFailed(asset.src)}
    />
  );
  if (small) return image;
  return (
    <picture>
      <source media="(max-width: 640px)" srcSet={asset.srcSmall} />
      {image}
    </picture>
  );
}

export function PhotoCredit({ asset }: { asset: MediaAsset }) {
  return (
    <p className="photo-credit">
      <a href={asset.sourceUrl} target="_blank" rel="noreferrer">
        {asset.author}
      </a>
      {", "}
      <a href={asset.licenseUrl} target="_blank" rel="noreferrer">
        {asset.license}
      </a>
    </p>
  );
}
