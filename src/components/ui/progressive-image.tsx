"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes, type SyntheticEvent } from "react";

type ProgressiveImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "alt"> & { alt: string };

export function ProgressiveImage({
  loading = "lazy",
  decoding = "async",
  onLoad,
  onError,
  ...props
}: ProgressiveImageProps) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    if (image.complete) setState(image.naturalWidth > 0 ? "loaded" : "error");
    else setState("loading");
  }, [props.src]);

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    setState("loaded");
    onLoad?.(event);
  };

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    setState("error");
    onError?.(event);
  };

  return (
    <img
      {...props}
      ref={imageRef}
      loading={loading}
      decoding={decoding}
      onLoad={handleLoad}
      onError={handleError}
      data-image-state={state}
      className={`progressive-image ${props.className ?? ""}`.trim()}
    />
  );
}
