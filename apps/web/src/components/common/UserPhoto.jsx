import React, { useState } from "react";

/** A profile photo that falls back to the initial when the link no longer works. */
export default function UserPhoto({ src, initial, alt = "" }) {
  const [failedSrc, setFailedSrc] = useState("");
  if (!src || src === failedSrc) return <span>{initial}</span>;
  // Google rejects some photo requests that carry a referrer.
  return <img src={src} alt={alt} referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} />;
}
