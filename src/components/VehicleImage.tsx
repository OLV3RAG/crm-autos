import React, { useState } from 'react';
import { Car } from 'lucide-react';

interface VehicleImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function VehicleImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: VehicleImageProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#090F1E] via-[#030712] to-[#0284C7]/20 border border-[#00F0FF]/25 text-[#00F0FF]/80 p-4 ${className}`}
      >
        <Car className="w-10 h-10 mb-2 opacity-75" aria-hidden="true" />
        <span className="font-mono text-xs text-slate-300 text-center">
          {fallbackLabel ?? alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
      draggable={false}
    />
  );
}
