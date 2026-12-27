"use client";

import Image, { type ImageProps } from "next/image";

// KV already serves the selected preview or original. Keep signed URLs and
// query parameters intact instead of going through Vinext's image endpoint.
function archiveLoader({ src }: { src: string }) {
  return src;
}

export default function ArchiveImage({ alt, loading = "eager", ...props }: Omit<ImageProps, "loader">) {
  return <Image {...props} alt={alt} loading={loading} loader={archiveLoader} />;
}
