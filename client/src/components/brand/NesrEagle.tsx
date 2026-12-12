import React, { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

interface NesrEagleProps {
  /** Width in px; height follows the video (960x438) */
  width?: number;
  className?: string;
}

/**
 * Nesr, the Arab Pro eagle: the same looping video as the opening splash (public/nesr-eagle.mp4),
 * with its edges faded into the page. Shows the still poster when motion is reduced.
 */
export const NesrEagle: React.FC<NesrEagleProps> = ({ width = 560, className = "" }) => {
  const ref = useRef<HTMLVideoElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    if (reduceMotion) {
      video.pause();
      return;
    }
    video.play().catch(() => {
      /* Autoplay can be blocked (e.g. low-power mode); the poster stays */
    });
  }, [reduceMotion]);

  return (
    <div className={`nesr-video relative shrink-0 ${className}`} style={{ width, aspectRatio: "960 / 438" }} aria-hidden="true">
      <video
        ref={ref}
        src="/nesr-eagle.mp4"
        poster="/nesr-poster.webp"
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        className="absolute inset-0 h-full w-full object-cover"
      />
    </div>
  );
};
