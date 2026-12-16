"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { TemplateVariant } from "@/lib/templates/registry";

/**
 * Preview thumbnail that opens the full-size render in a lightbox.
 *
 * Uses the native <dialog> element — no dependency, Escape-to-close and focus
 * trapping come free from the platform. A plain link to the .jpg is kept as
 * the fallback for anyone without JS, so the image is always reachable.
 */
export default function TemplatePreview({
  variant,
  serviceName,
}: {
  variant: TemplateVariant;
  serviceName: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  const alt = `${serviceName} — ${variant.name} design preview`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${variant.name} design larger`}
        className="group block w-full cursor-zoom-in border border-lcr-line bg-lcr-white p-2 transition hover:border-lcr-red hover:shadow-md"
      >
        <span className="relative block aspect-[8.5/11] w-full">
          <Image
            src={variant.preview}
            alt={alt}
            fill
            sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
            className="object-contain"
          />
        </span>
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // Backdrop click: the dialog element itself is the backdrop.
          if (event.target === dialogRef.current) setOpen(false);
        }}
        className="max-h-[92dvh] max-w-[92vw] bg-transparent backdrop:bg-black/70"
      >
        <div className="flex flex-col items-center gap-3">
          {/* Only mounted while open. A closed <dialog> is display:none, but
              browsers still fetch images inside it — three extra full-size
              downloads on a phone, for a lightbox most agents never open. */}
          {open && (
            <Image
              src={variant.preview}
              alt={alt}
              width={850}
              height={1100}
              sizes="90vw"
              className="max-h-[80dvh] w-auto bg-lcr-white object-contain shadow-2xl"
            />
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="bg-lcr-red px-5 py-2.5 text-sm font-semibold tracking-[0.12em] text-lcr-white uppercase hover:bg-lcr-red-dark"
            >
              Close
            </button>
            <a
              href={variant.preview}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-lcr-white px-5 py-2.5 text-sm font-semibold tracking-[0.12em] text-lcr-black uppercase hover:text-lcr-red"
            >
              Open full size
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
