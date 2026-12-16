/**
 * LCR Marketing Portal — flyer template registry.
 *
 * One entry per service, each with its design variants. The gallery page
 * renders from this list, so adding a new design later = add one object here
 * + drop its preview image in /public/template-previews/.
 *
 * Preview images are placeholder renders (fictional "1234 Main Street" data,
 * Leslie Cain shown with the role "AGENT" — previews only; production flyers
 * use the requesting agent's real info, and only Leslie is titled "Broker").
 */

export type ServiceId =
  | 'open_house'
  | 'new_listing'
  | 'just_sold'
  | 'price_drop'
  | 'under_contract'
  | 'coming_soon'
  | 'back_on_market'
  | 'just_leased'
  | 'open_house_recap'
  | 'land_acreage';

export interface TemplateVariant {
  /** Stable id stored on the request row (template_variant column). */
  id: string;
  /** Display name shown on the gallery card. */
  name: string;
  /** One-line description for the card. */
  description: string;
  /** Path under /public. */
  preview: string;
}

/** The property brochure. Its own asset, not a fourth flyer design. */
export const BROCHURE_VARIANT = 'brochure';

/** The social pack. One request, three image files. */
export const SOCIAL_VARIANT = 'social';

const V = (svc: ServiceId): TemplateVariant[] => [
  {
    id: 'v1',
    name: 'Editorial',
    description: 'Magazine look — photo collage, script accent, agent spotlight.',
    preview: `/template-previews/${svc}-v1.jpg`,
  },
  {
    id: 'v2',
    name: 'Classic',
    description: 'Clean serif layout with icon highlights and full-width hero.',
    preview: `/template-previews/${svc}-v2.jpg`,
  },
  {
    id: 'v3',
    name: 'Banner',
    description: 'Bold red banner, photo grid, agent card, listing details.',
    preview: `/template-previews/${svc}-v3.jpg`,
  },
];

/**
 * Offered on new_listing only, for now. The brochure is the leave-behind for a
 * showing, so it belongs to a live listing; the sold and under-contract
 * occasions have nobody to hand it to.
 */
const BROCHURE: TemplateVariant = {
  id: BROCHURE_VARIANT,
  name: 'Property Brochure',
  description: 'Two-page Letter leave-behind — full-page photo, listing details, print-ready PDF.',
  preview: `/template-previews/new_listing-${BROCHURE_VARIANT}.jpg`,
};

/**
 * Offered on every occasion. A listing that is worth a flyer is worth a post,
 * and the occasion label on the artwork comes from the service itself.
 */
const SOCIAL: TemplateVariant = {
  id: SOCIAL_VARIANT,
  name: 'Social Pack',
  description: 'Three images in one go — feed post, story, and link card, sized for each.',
  preview: `/template-previews/social-${SOCIAL_VARIANT}.jpg`,
};

export const TEMPLATE_VARIANTS: Record<ServiceId, TemplateVariant[]> = {
  open_house: [...V('open_house'), SOCIAL],
  new_listing: [...V('new_listing'), BROCHURE, SOCIAL],
  just_sold: [...V('just_sold'), SOCIAL],
  price_drop: [...V('price_drop'), SOCIAL],
  under_contract: [...V('under_contract'), SOCIAL],
  coming_soon: [...V('coming_soon'), SOCIAL],
  back_on_market: [...V('back_on_market'), SOCIAL],
  just_leased: [...V('just_leased'), SOCIAL],
  open_house_recap: [...V('open_house_recap'), SOCIAL],
  land_acreage: [...V('land_acreage'), SOCIAL],
};

export const DEFAULT_VARIANT = 'v1';

export function isValidVariant(service: string, variant: string): boolean {
  const list = TEMPLATE_VARIANTS[service as ServiceId];
  return !!list && list.some((v) => v.id === variant);
}
