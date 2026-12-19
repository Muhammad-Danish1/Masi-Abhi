import { logoSvg } from '@masi/ui-tokens/artwork';
import type * as React from 'react';

/** `a-login` frame: deep-teal brand panel + the form card on cream. */
export function AuthShell({
  headline,
  sub,
  children,
}: {
  headline: string;
  sub: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-wrap">
      <section className="relative flex min-h-[420px] flex-[1_1_480px] flex-col justify-between overflow-hidden bg-[#0B4A44] p-12 text-white">
        {/* Soft brand pattern in place of the design's photo (not in the design export). */}
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.22]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 18% 22%, #F4B03E 0, transparent 38%), radial-gradient(circle at 82% 78%, #2E8B7E 0, transparent 45%)',
          }}
        />
        <div className="relative flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- inline SVG logo */}
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(logoSvg)}`}
            alt=""
            className="size-12 rounded-[15px]"
          />
          <span className="flex flex-col">
            <span className="text-xl font-extrabold">Masi Abhi</span>
            <span className="text-[11px] font-bold tracking-[0.08em] text-marigold uppercase">
              Admin console
            </span>
          </span>
        </div>
        <div className="relative flex max-w-[460px] flex-col gap-4">
          <h1 className="text-[40px] leading-[1.1] font-extrabold tracking-[-0.02em]">
            {headline}
          </h1>
          <p className="text-[15px] leading-normal text-[#CFE3DF]">{sub}</p>
        </div>
        <span className="relative text-xs text-[#8DB5AE]">
          © 2026 Masi Abhi · Internal use only
        </span>
      </section>
      <section className="flex flex-[999_1_480px] items-center justify-center bg-background px-6 py-12">
        <div className="flex w-full max-w-[440px] flex-col gap-5 rounded-[24px] border bg-card p-9">
          {children}
        </div>
      </section>
    </div>
  );
}

/** `.card-soft` info strip under a form. */
export function Hint({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 rounded-[14px] bg-primary-soft p-3 text-xs text-[#2C4F4A] [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:text-primary">
      {icon}
      <span>{children}</span>
    </div>
  );
}
