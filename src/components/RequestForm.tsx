"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Typeahead, { type TypeaheadOption } from "@/components/Typeahead";
import SignedInAs, { SignInWall, useMe } from "@/components/SignedInAs";
import type { ExtraField, ListingSource } from "@/lib/types";

type Props = {
  serviceId: string;
  displayName: string;
  listingSource: ListingSource;
  extraFields: ExtraField[];
  /** Chosen design, already validated server-side. */
  templateVariant: string;
  /** Display name of that design, for the "you picked X" line. */
  templateName?: string;
};

async function fetchOptions(url: string): Promise<TypeaheadOption[]> {
  const response = await fetch(url);
  if (!response.ok) return [];
  const data = (await response.json()) as { options?: TypeaheadOption[] };
  return data.options ?? [];
}

/**
 * Order a piece of marketing.
 *
 * Two fields are gone from the top of this form: "Your name" and "Send it to".
 *
 * The name was never a check. It was a claim, and any agent could claim to be
 * any other — which is the whole reason signing in exists. It now comes off the
 * session, and the server ignores anything this form might say about it.
 *
 * The address went with it. A finished piece carrying your face and your phone
 * number now lands in your own inbox, full stop. Sending it somewhere else was
 * occasionally handy and is one forward away, which is a fair trade for never
 * having to wonder where a piece of LCR marketing was delivered.
 */
export default function RequestForm({
  serviceId,
  displayName,
  listingSource,
  extraFields,
  templateVariant,
  templateName,
}: Props) {
  const router = useRouter();
  const me = useMe();

  const [listing, setListing] = useState<TypeaheadOption | null>(null);
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const needsListing = listingSource !== "none";

  function validate(): boolean {
    const next: Record<string, string> = {};

    if (needsListing && !listing) {
      next.listing = "Pick the listing from the list.";
    }
    for (const field of extraFields) {
      if (field.required && !(extras[field.name] ?? "").trim()) {
        next[`extra:${field.name}`] = `${field.label} is needed.`;
      }
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!validate()) return;

    setSubmitting(true);
    setErrors({});

    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: serviceId,
          listing_mls_id: listing?.id ?? "",
          extra_fields: extras,
          template_variant: templateVariant,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        request_id?: string;
        error?: string;
        code?: string;
      };

      if (!response.ok || !data.request_id) {
        // A session that lapsed mid-order should send them to sign in rather
        // than showing an error they cannot act on.
        if (data.code === "signed_out") {
          window.location.assign(
            `/signin?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
          );
          return;
        }
        setErrors({
          form:
            data.error ??
            "Something went sideways on our end. Give it another go in a minute.",
        });
        setSubmitting(false);
        return;
      }

      router.push(
        `/request/${serviceId}/confirmation?id=${encodeURIComponent(data.request_id)}&variant=${encodeURIComponent(templateVariant)}`,
      );
    } catch {
      setErrors({
        form: "Couldn't reach the marketing desk. Check your signal and try again.",
      });
      setSubmitting(false);
    }
  }

  if (me.status === "loading") {
    return (
      <p className="border border-lcr-line bg-lcr-white px-4 py-3 text-sm text-lcr-muted">
        One moment…
      </p>
    );
  }
  if (me.status === "out") return <SignInWall what={`A ${displayName}`} />;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {/* Carried in the POST body; present in the DOM so the choice is
          inspectable and survives a back-navigation to this page. */}
      <input type="hidden" name="template_variant" value={templateVariant} />

      {templateName && (
        <p className="border border-lcr-line bg-lcr-paper px-4 py-3 text-sm text-lcr-ink">
          <span className="font-semibold">Design:</span> {templateName}{" "}
          <Link
            href={`/templates/${serviceId}`}
            className="ml-1 font-semibold text-lcr-red hover:underline"
          >
            Change
          </Link>
        </p>
      )}

      <SignedInAs me={me.me} />

      {needsListing && (
        <Typeahead
          label={listingSource === "sold" ? "Which sold listing?" : "Which listing?"}
          placeholder="Start typing the address"
          help={
            listingSource === "sold"
              ? "Search LCR's sold listings by address, city or MLS number."
              : "Search LCR's active listings by address, city or MLS number."
          }
          emptyMessage="No listing matches that. Try just the street name."
          required
          error={errors.listing}
          search={(query) =>
            fetchOptions(
              `/api/listings?service=${encodeURIComponent(serviceId)}&q=${encodeURIComponent(query)}`,
            )
          }
          onSelect={setListing}
        />
      )}

      {extraFields.map((field) => {
        const fieldId = `extra-${field.name}`;
        const fieldError = errors[`extra:${field.name}`];
        /* A "number" field renders as a text input with a numeric keypad
           rather than <input type="number">. Agents type "$285,000" and
           "6.5%", and a native number input silently discards both -- it
           would hand the server a blank where a price should be. The cost
           worksheet's parser strips the ornament on the other end instead,
           and refuses anything that is still not a number. */
        const value = extras[field.name] ?? "";
        const onChange = (next: string) =>
          setExtras((current) => ({ ...current, [field.name]: next }));
        const className = `mt-2 w-full border bg-lcr-white px-3 py-3 text-base text-lcr-ink placeholder:text-lcr-muted/70 ${
          fieldError ? "border-lcr-red" : "border-lcr-line"
        }`;

        return (
          <div key={field.name}>
            <label
              htmlFor={fieldId}
              className="block text-sm font-semibold tracking-wide text-lcr-black"
            >
              {field.label}
              {field.required && <span className="ml-1 text-lcr-red">*</span>}
            </label>
            {field.help && (
              <p className="mt-1 text-xs text-lcr-muted">{field.help}</p>
            )}

            {field.type === "textarea" ? (
              <textarea
                id={fieldId}
                rows={3}
                maxLength={field.maxLength}
                placeholder={field.placeholder}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={Boolean(fieldError)}
                className={className}
              />
            ) : field.type === "select" ? (
              <select
                id={fieldId}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={Boolean(fieldError)}
                className={className}
              >
                <option value="">Choose one…</option>
                {(field.options ?? []).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={fieldId}
                type={field.type === "date" || field.type === "datetime-local" ? field.type : "text"}
                inputMode={field.type === "number" ? "decimal" : undefined}
                maxLength={field.maxLength}
                placeholder={field.placeholder}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={Boolean(fieldError)}
                className={className}
              />
            )}

            {fieldError && (
              <p className="mt-1.5 text-sm text-lcr-red">{fieldError}</p>
            )}
          </div>
        );
      })}

      {errors.form && (
        <p
          role="alert"
          className="border border-lcr-red bg-lcr-red-tint px-4 py-3 text-sm text-lcr-red"
        >
          {errors.form}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full bg-lcr-red px-6 py-4 font-[family-name:var(--font-display)] text-sm font-semibold tracking-[0.14em] text-lcr-white uppercase transition hover:bg-lcr-red-dark disabled:opacity-60"
      >
        {submitting ? "Sending it over…" : `Send me the ${displayName}`}
      </button>

      <p className="text-center text-xs text-lcr-muted">
        Goes to the email address on your roster row, usually the same business
        day.
      </p>
    </form>
  );
}
