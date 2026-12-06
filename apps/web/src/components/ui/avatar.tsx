import { avatarSvgFor } from '@masi/ui-tokens/artwork';
import { cn } from '@/lib/utils';

/** `.av` — photo when given, the design's illustration otherwise. */
function Avatar({
  src,
  seed = '',
  kind = 'woman',
  size = 40,
  className,
  alt = '',
}: {
  src?: string | null;
  seed?: string;
  kind?: 'woman' | 'girl' | 'man';
  size?: 32 | 36 | 40 | 48 | 56 | 64 | 80;
  className?: string;
  alt?: string;
}) {
  const url = src ?? `data:image/svg+xml;utf8,${encodeURIComponent(avatarSvgFor(seed, kind))}`;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs and inline SVG
    <img
      src={url}
      alt={alt}
      width={size}
      height={size}
      className={cn('shrink-0 rounded-full bg-[#F3E2CB] object-cover', className)}
      style={{ width: size, height: size }}
    />
  );
}

export { Avatar };
