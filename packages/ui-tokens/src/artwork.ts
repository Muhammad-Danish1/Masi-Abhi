/**
 * Illustrated artwork from the design canvas (design-source `/_blob/…`
 * placeholders): the app logo, six avatar illustrations and the map
 * background. Kept as SVG strings so they scale crisply and need no assets.
 */

export const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="28" fill="#0E5A52"/><path d="M26 46 48 28l22 18v22a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4z" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linejoin="round"/><path d="M48 65s-10-6-10-12.5a5.5 5.5 0 0 1 10-3.2 5.5 5.5 0 0 1 10 3.2C58 59 48 65 48 65z" fill="#F4B03E"/><circle cx="73" cy="23" r="6" fill="#F4B03E"/></svg>`;

interface DupattaPalette {
  bg: string;
  clothes: string;
  dupatta: string;
  skin: string;
}

const dupatta = ({ bg, clothes, dupatta: d, skin }: DupattaPalette) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><path d="M8 64c2-13 11-20 24-20s22 7 24 20z" fill="${clothes}"/><path d="M13 44c-2-19 6-32 19-32s21 13 19 32c-3-5-7-8-11-8H24c-4 0-8 3-11 8z" fill="${d}"/><ellipse cx="32" cy="31" rx="9.5" ry="11" fill="${skin}"/><path d="M22.5 29c0-7 4-11 9.5-11s9.5 4 9.5 11c-2.5-3.5-5.5-5-9.5-5s-7 1.5-9.5 5z" fill="#2A1B14"/><path d="M13 44c2 8 3 14 3 20h7c0-8 1-14 4-19z" fill="${d}"/></svg>`;

/** The six illustrated avatars, in design order. */
export const avatarSvgs = [
  dupatta({ bg: '#F3E2CB', clothes: '#0E5A52', dupatta: '#D2553A', skin: '#B9825A' }),
  dupatta({ bg: '#ECE5F4', clothes: '#E09A2D', dupatta: '#6E4A9A', skin: '#9C6644' }),
  dupatta({ bg: '#DDEBF5', clothes: '#C2483A', dupatta: '#1F6FB2', skin: '#C8956B' }),
  dupatta({ bg: '#E3F0E6', clothes: '#6E4A9A', dupatta: '#2E8B57', skin: '#A9714B' }),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#FDF1DC"/><path d="M19 42c-3-15 3-27 13-27s16 12 13 27z" fill="#2A1B14"/><path d="M8 64c2-13 11-20 24-20s22 7 24 20z" fill="#1F6FB2"/><ellipse cx="32" cy="30" rx="9.5" ry="11" fill="#C8956B"/><path d="M22.5 28c0-7 4-11.5 9.5-11.5s9.5 4.5 9.5 11.5c-3-4-6-5.5-9.5-5.5s-6.5 1.5-9.5 5.5z" fill="#2A1B14"/><path d="M12 54c9-7 28-9 40 3l-1 7H14z" fill="#F4B03E"/></svg>`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#E3F0ED"/><path d="M8 64c2-13 11-20 24-20s22 7 24 20z" fill="#3D4F4B"/><path d="M28 42h8v7h-8z" fill="#B07A52"/><ellipse cx="32" cy="30" rx="10" ry="11.5" fill="#B07A52"/><path d="M22 28c0-8 4.5-12 10-12s10 4 10 12c-1-4-4-6-10-6s-9 2-10 6z" fill="#1E140F"/><path d="M23 32c1 7 5 10.5 9 10.5s8-3.5 9-10.5c-2 3-5 4-9 4s-7-1-9-4z" fill="#1E140F"/></svg>`,
] as const;

/** Stable illustration for a person without a photo (same id → same picture). */
export function avatarSvgFor(seed: string, kind: 'woman' | 'girl' | 'man' = 'woman'): string {
  if (kind === 'girl') return avatarSvgs[4];
  if (kind === 'man') return avatarSvgs[5];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return avatarSvgs[h % 4] as string;
}

export const mapSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 520" preserveAspectRatio="xMidYMid slice"><rect width="390" height="520" fill="#E4ECE3"/><rect x="20" y="24" width="110" height="80" rx="10" fill="#CFE2CF"/><rect x="250" y="300" width="120" height="96" rx="10" fill="#CFE2CF"/><rect x="40" y="420" width="90" height="80" rx="10" fill="#CFE2CF"/><rect x="160" y="20" width="76" height="52" rx="6" fill="#EDE6DA"/><rect x="264" y="22" width="104" height="70" rx="6" fill="#EDE6DA"/><rect x="24" y="150" width="96" height="70" rx="6" fill="#EDE6DA"/><rect x="160" y="150" width="70" height="90" rx="6" fill="#EDE6DA"/><rect x="264" y="150" width="104" height="70" rx="6" fill="#EDE6DA"/><rect x="24" y="270" width="96" height="100" rx="6" fill="#EDE6DA"/><rect x="160" y="290" width="70" height="80" rx="6" fill="#EDE6DA"/><rect x="160" y="420" width="70" height="80" rx="6" fill="#EDE6DA"/><rect x="264" y="430" width="104" height="70" rx="6" fill="#EDE6DA"/><path d="M0 124H390M0 250H390M0 400H390" stroke="#FFFFFF" stroke-width="14"/><path d="M140 0V520M248 0V520" stroke="#FFFFFF" stroke-width="12"/><path d="M0 330 140 300 248 312 390 270" stroke="#FFFFFF" stroke-width="8" fill="none"/><path d="M0 470C80 450 160 470 248 440S360 410 390 420" stroke="#BFD6E6" stroke-width="10" fill="none"/></svg>`;
