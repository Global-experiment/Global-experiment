import type { SVGProps } from "react";

/**
 * UI icons as drawn in the client's Figma: the vector paths are taken
 * verbatim from figma.pdf (2026-10-02 export) — each glyph's exported
 * outline, offset to its integer-aligned icon frame and scaled to a 24-unit
 * grid. Re-extract from figma.pdf rather than hand-editing a path.
 *
 * Client rule (latest review): every generic platform icon is OUTLINED,
 * except on a PRIMARY call-to-action, which uses the FILLED form — the
 * filled glyphs below are Figma's own primary-CTA artwork. Payment brand
 * marks are separate assets (donate/PaymentMarks), not icons.
 *
 * Entries marked "not in Figma" have no Figma source and stay Material
 * Symbols Sharp (Apache-2.0).
 */
export const iconPaths = {
  // figma.pdf p1, frame (16, 234) 16px
  how_to_vote:
    "M18 13.001L17.32 13.001L15.32 15.001L17.23 15.001L19 17.001L5 17.001L6.78 15.001L8.83 15.001L6.83 13.001L6 13.001L3 16.001L3 20.001C3 21.101 3.89 22.001 4.99 22.001L19 22.001C20.1 22.001 21 21.111 21 20.001L21 16.001L18 13.001ZM19 20.001L5 20.001L5 19.001L19 19.001L19 20.001ZM11.34 15.021C11.73 15.411 12.36 15.411 12.75 15.021L19.11 8.661C19.5 8.271 19.5 7.641 19.11 7.251L14.16 2.301C13.78 1.901 13.15 1.901 12.76 2.291L6.39 8.661C6 9.051 6 9.681 6.39 10.071L11.34 15.021ZM13.46 4.411L17 7.951L12.05 12.901L8.51 9.361L13.46 4.411Z",
  // figma.pdf p1, frame (16, 282) 16px
  insert_drive_file: "M14 2L6 2C4.9 2 4.01 2.9 4.01 4L4 20C4 21.1 4.89 22 5.99 22L18 22C19.1 22 20 21.1 20 20L20 8L14 2ZM6 20L6 4L13 4L13 9L18 9L18 20L6 20Z",
  // figma.pdf p1, frame (218, 282) 16px
  toll: "M15 4C10.58 4 7 7.58 7 12C7 16.42 10.58 20 15 20C19.42 20 23 16.42 23 12C23 7.58 19.42 4 15 4ZM15 18C11.69 18 9 15.31 9 12C9 8.69 11.69 6 15 6C18.31 6 21 8.69 21 12C21 15.31 18.31 18 15 18ZM3 12C3 9.39 4.67 7.17 7 6.35L7 4.26C3.55 5.15 1 8.27 1 12C1 15.73 3.55 18.85 7 19.74L7 17.65C4.67 16.83 3 14.61 3 12Z",
  // figma.pdf p1, frame (16, 330) 16px
  mail: "M22 6C22 4.9 21.1 4 20 4L4 4C2.9 4 2 4.9 2 6L2 18C2 19.1 2.9 20 4 20L20 20C21.1 20 22 19.1 22 18L22 6ZM20 6L12 10.99L4 6L20 6ZM20 18L4 18L4 8L12 13L20 8L20 18Z",
  // figma.pdf p1, frame (218, 330) 16px
  volunteer_activism:
    "M16.5 12.75C19.59 9.94 22.5 7.31 22.5 5.05C22.5 3.2 21.05 1.75 19.2 1.75C18.16 1.75 17.15 2.24 16.5 3C15.84 2.24 14.84 1.75 13.8 1.75C11.95 1.75 10.5 3.2 10.5 5.05C10.5 7.31 13.41 9.94 16.5 12.75ZM13.8 3.75C14.24 3.75 14.69 3.96 14.98 4.3L16.5 6.09L18.02 4.3C18.31 3.96 18.76 3.75 19.2 3.75C19.94 3.75 20.5 4.31 20.5 5.05C20.5 6.17 18.46 8.22 16.5 10.04C14.54 8.22 12.5 6.16 12.5 5.05C12.5 4.31 13.06 3.75 13.8 3.75ZM19.5 15.75L17.5 15.75C17.5 14.55 16.75 13.47 15.63 13.05L9.47 10.75L1.5 10.75L1.5 21.75L7.5 21.75L7.5 20.31L14.5 22.25L22.5 19.75L22.5 18.75C22.5 17.09 21.16 15.75 19.5 15.75ZM3.5 19.75L3.5 12.75L5.5 12.75L5.5 19.75L3.5 19.75ZM14.47 20.16L7.5 18.23L7.5 12.75L9.11 12.75L14.93 14.92C15.27 15.05 15.5 15.38 15.5 15.75C15.5 15.75 13.51 15.7 13.2 15.6L10.82 14.81L10.19 16.71L12.57 17.5C13.08 17.67 13.61 17.76 14.15 17.76L19.5 17.76C19.89 17.76 20.24 17.99 20.4 18.32L14.47 20.16Z",
  // figma.pdf p15, frame (8, 116) 16px
  arrow_back: "M20 11L7.83 11L13.42 5.41L12 4L4 12L12 20L13.41 18.59L7.83 13L20 13L20 11Z",
  // figma.pdf p15, frame (364, 116) 16px
  share:
    "M18 16.12C17.24 16.12 16.56 16.42 16.04 16.89L8.91 12.74C8.96 12.51 9 12.28 9 12.04C9 11.8 8.96 11.57 8.91 11.34L15.96 7.23C16.5 7.73 17.21 8.04 18 8.04C19.66 8.04 21 6.7 21 5.04C21 3.38 19.66 2.04 18 2.04C16.34 2.04 15 3.38 15 5.04C15 5.28 15.04 5.51 15.09 5.74L8.04 9.85C7.5 9.35 6.79 9.04 6 9.04C4.34 9.04 3 10.38 3 12.04C3 13.7 4.34 15.04 6 15.04C6.79 15.04 7.5 14.73 8.04 14.23L15.16 18.39C15.11 18.6 15.08 18.82 15.08 19.04C15.08 20.65 16.39 21.96 18 21.96C19.61 21.96 20.92 20.65 20.92 19.04C20.92 17.43 19.61 16.12 18 16.12ZM18 4.04C18.55 4.04 19 4.49 19 5.04C19 5.59 18.55 6.04 18 6.04C17.45 6.04 17 5.59 17 5.04C17 4.49 17.45 4.04 18 4.04ZM6 13.04C5.45 13.04 5 12.59 5 12.04C5 11.49 5.45 11.04 6 11.04C6.55 11.04 7 11.49 7 12.04C7 12.59 6.55 13.04 6 13.04ZM18 20.06C17.45 20.06 17 19.61 17 19.06C17 18.51 17.45 18.06 18 18.06C18.55 18.06 19 18.51 19 19.06C19 19.61 18.55 20.06 18 20.06Z",
  // figma.pdf p15, frame (388, 116) 16px
  more_vert:
    "M12 8C13.1 8 14 7.1 14 6C14 4.9 13.1 4 12 4C10.9 4 10 4.9 10 6C10 7.1 10.9 8 12 8ZM12 10C10.9 10 10 10.9 10 12C10 13.1 10.9 14 12 14C13.1 14 14 13.1 14 12C14 10.9 13.1 10 12 10ZM12 16C10.9 16 10 16.9 10 18C10 19.1 10.9 20 12 20C13.1 20 14 19.1 14 18C14 16.9 13.1 16 12 16Z",
  // figma.pdf p15, frame (16, 156) 16px
  search:
    "M15.755 14.255L14.965 14.255L14.685 13.985C15.665 12.845 16.255 11.365 16.255 9.755C16.255 6.165 13.345 3.255 9.755 3.255C6.165 3.255 3.255 6.165 3.255 9.755C3.255 13.345 6.165 16.255 9.755 16.255C11.365 16.255 12.845 15.665 13.985 14.685L14.255 14.965L14.255 15.755L19.255 20.745L20.745 19.255L15.755 14.255ZM9.755 14.255C7.265 14.255 5.255 12.245 5.255 9.755C5.255 7.265 7.265 5.255 9.755 5.255C12.245 5.255 14.255 7.265 14.255 9.755C14.255 12.245 12.245 14.255 9.755 14.255Z",
  // figma.pdf p15 expand_less, mirrored vertically for collapsed rows
  expand_more: "M7.41 8.295L12 12.875L16.59 8.295L18 9.705L12 15.705L6 9.705L7.41 8.295Z",
  // figma.pdf p15, frame (388, 352) 16px
  expand_less: "M7.41 15.705L12 11.125L16.59 15.705L18 14.295L12 8.295L6 14.295L7.41 15.705Z",
  // figma.pdf p4, frame (8, 22) 16px
  close: "M19 6.41L17.59 5L12 10.59L6.41 5L5 6.41L10.59 12L5 17.59L6.41 19L12 13.41L17.59 19L19 17.59L13.41 12L19 6.41Z",
  // figma.pdf p4, frame (16, 294) 16px
  lightbulb:
    "M9 21C9 21.55 9.45 22 10 22L14 22C14.55 22 15 21.55 15 21L15 20L9 20L9 21ZM12 2C8.14 2 5 5.14 5 9C5 11.38 6.19 13.47 8 14.74L8 17C8 17.55 8.45 18 9 18L15 18C15.55 18 16 17.55 16 17L16 14.74C17.81 13.47 19 11.38 19 9C19 5.14 15.86 2 12 2ZM14.85 13.1L14 13.7L14 16L10 16L10 13.7L9.15 13.1C7.8 12.16 7 10.63 7 9C7 6.24 9.24 4 12 4C14.76 4 17 6.24 17 9C17 10.63 16.2 12.16 14.85 13.1Z",
  // figma.pdf p4, frame (16, 342) 16px
  new_releases:
    "M23 11.995L20.56 9.215L20.9 5.535L17.29 4.715L15.4 1.535L12 2.995L8.6 1.535L6.71 4.715L3.1 5.525L3.44 9.205L1 11.995L3.44 14.775L3.1 18.465L6.71 19.285L8.6 22.465L12 20.995L15.4 22.455L17.29 19.275L20.9 18.455L20.56 14.775L23 11.995ZM18.49 14.105L18.75 16.895L16.01 17.515L14.58 19.925L12 18.815L9.42 19.925L7.99 17.515L5.25 16.895L5.51 14.095L3.66 11.995L5.51 9.875L5.25 7.095L7.99 6.485L9.42 4.075L12 5.175L14.58 4.065L16.01 6.475L18.75 7.095L18.49 9.885L20.34 11.995L18.49 14.105ZM11 14.995L13 14.995L13 16.995L11 16.995L11 14.995ZM11 6.995L13 6.995L13 12.995L11 12.995L11 6.995Z",
  // figma.pdf p31, frame (274, 158) 16px
  content_copy: "M16.5 1L2.5 1L2.5 17L4.5 17L4.5 3L16.5 3L16.5 1ZM21.5 5L6.5 5L6.5 23L21.5 23L21.5 5ZM19.5 21L8.5 21L8.5 7L19.5 7L19.5 21Z",
  // figma.pdf p31, frame (298, 158) 16px
  check_circle:
    "M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM12 20C7.59 20 4 16.41 4 12C4 7.59 7.59 4 12 4C16.41 4 20 7.59 20 12C20 16.41 16.41 20 12 20ZM16.59 7.58L10 14.17L7.41 11.59L6 13L10 17L18 9L16.59 7.58Z",
  // figma.pdf p20, frame (8, 196) 12px
  warning:
    "M12 6.49L19.53 19.5L4.47 19.5L12 6.49ZM12 2.5L1 21.5L23 21.5L12 2.5ZM13 16.5L11 16.5L11 18.5L13 18.5L13 16.5ZM13 10.5L11 10.5L11 14.5L13 14.5L13 10.5Z",
  // figma.pdf p23, frame (8, 107) 16px
  check_box:
    "M19 3L5 3C3.89 3 3 3.9 3 5L3 19C3 20.1 3.89 21 5 21L19 21C20.11 21 21 20.1 21 19L21 5C21 3.9 20.11 3 19 3ZM10 17L5 12L6.41 10.59L10 14.17L17.59 6.58L19 8L10 17Z",
  // figma.pdf p23, frame (8, 53) 16px
  check_box_outline_blank: "M19 5L19 19L5 19L5 5L19 5ZM19 3L5 3C3.9 3 3 3.9 3 5L3 19C3 20.1 3.9 21 5 21L19 21C20.1 21 21 20.1 21 19L21 5C21 3.9 20.1 3 19 3Z",
  // Common pages.pdf p28 (Donate, "Direct debit SEPA" row), frame (16, 614) 16px
  account_balance:
    "M7 11L5 11L5 18L7 18ZM13 11L11 11L11 18L13 18ZM21.5 20L2.5 20L2.5 22L21.5 22ZM19 11L17 11L17 18L19 18ZM12 4.26L17.21 7L6.79 7ZM12 2L2.5 7L2.5 9L21.5 9L21.5 7Z",
  // Common pages.pdf p28 (Donate header, Treasury link), frame (364, 116) 16px
  leaderboard: "M16 11L16 3L8 3L8 9L2 9L2 21L22 21L22 11ZM10 5L14 5L14 19L10 19ZM4 11L8 11L8 19L4 19ZM20 19L16 19L16 13L20 13Z",
  // Common pages.pdf p11 (Treasury sort, "Date, Latest first"), frame (202, 156) 16px; same glyph on p13
  arrow_downward: "M19.998 12L18.592 10.588L13.002 16.172L13.002 4.002L10.998 4.002L10.998 16.172L5.42 10.582L4.002 12L12 19.998Z",
  // not in Figma — Material Symbols Sharp (Document history menu entry)
  history:
    "M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.25 2.52.77-1.29-3.52-2.09V8H12z",
  // not in Figma — temporary theme toggle (client feedback item 7)
  light_mode:
    "M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zm-1-6v4h2V1h-2zm0 18v4h2v-4h-2zm12-8h-4v2h4v-2zM5 11H1v2h4v-2zm11.24 6.66 2.47 2.47 1.41-1.41-2.47-2.47-1.41 1.41zM3.87 5.28l2.47 2.47 1.41-1.41-2.47-2.47-1.41 1.41zm2.47 10.96-2.47 2.47 1.41 1.41 2.47-2.47-1.41-1.41zM18.72 3.87l-2.47 2.47 1.41 1.41 2.47-2.47-1.41-1.41z",
  dark_mode: "M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z",
  // Home.pdf "Home v0.2 - Consent banner", Accept: public/assets/icons/figma/check.svg (Material Symbols outlined,
  // `npm run icons:add -- check`), on its own 960-unit grid (ICON_VIEWBOX)
  check: "M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z",
} as const;

/** Glyphs kept on the grid they were downloaded with (Material Symbols: 960 units); every other one is 24 units. */
const ICON_VIEWBOX: Partial<Record<keyof typeof iconPaths, string>> = { check: "0 -960 960 960" };

/** Filled forms, used only on primary CTAs (see Button). */
export const filledIconPaths = {
  // figma.pdf p1 (sticky primary CTA), frame (16, 1870) 16px
  how_to_vote:
    "M18 13.2L17.32 13.2L15.32 15.2L17.23 15.2L19 17.2L5 17.2L6.78 15.2L8.83 15.2L6.83 13.2L6 13.2L3 16.2L3 22.2L21 22.2L21 16.2L18 13.2ZM19.81 8.16L13.45 1.8L5.68 9.56L12.04 15.92L19.81 8.16ZM13.46 4.61L17 8.15L12.05 13.1L8.51 9.56L13.46 4.61Z",
  // figma.pdf p7 (sticky primary CTA), frame (16, 866) 16px
  volunteer_activism:
    "M5.5 11L1.5 11L1.5 22L5.5 22L5.5 11ZM16.5 3.25C17.15 2.49 18.16 2 19.2 2C21.05 2 22.5 3.45 22.5 5.3C22.5 7.57 19.59 10.2 16.5 13C13.41 10.19 10.5 7.56 10.5 5.3C10.5 3.45 11.95 2 13.8 2C14.84 2 15.85 2.49 16.5 3.25ZM22.5 17L13.5 17L11.41 16.27L11.74 15.32L13.5 16L17.5 16L17.5 14L9.47 11L7.5 11L7.5 20.02L14.5 22L22.5 19L22.5 17Z",
} as const;

export type IconName = keyof typeof iconPaths;
export type IconVariant = "outlined" | "filled";

export function hasFilledVariant(name: IconName): name is keyof typeof filledIconPaths {
  return name in filledIconPaths;
}

/** The path for a variant; a glyph with no filled form stays outlined. */
export function iconPath(name: IconName, variant: IconVariant = "outlined"): string {
  return variant === "filled" && hasFilledVariant(name) ? filledIconPaths[name] : iconPaths[name];
}

interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  variant?: IconVariant;
  /**
   * Visible artwork box in CSS px. 16 everywhere (client: "visible icons are
   * exactly 16px square"); 12 only for the Waitlist warning mark, which
   * Figma draws at 12px; 24 for checkboxes only (client feedback 2026-10-19).
   */
  size?: 12 | 16 | 24;
}

/**
 * Decorative by default (aria-hidden): every icon in this UI sits next to a
 * text label or inside a control that carries its own accessible name.
 */
export function Icon({ name, variant = "outlined", size = 16, className = "", ...rest }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox={ICON_VIEWBOX[name] ?? "0 0 24 24"}
      width={size}
      height={size}
      // In rem, so icons follow the public scale (16 = 1rem); the attributes are the fallback.
      style={{ width: `${size / 16}rem`, height: `${size / 16}rem`, ...rest.style }}
      fill="currentColor"
      data-icon={name}
      data-variant={variant === "filled" && hasFilledVariant(name) ? "filled" : "outlined"}
      className={`shrink-0 ${className}`}
      {...rest}
    >
      <path d={iconPath(name, variant)} />
    </svg>
  );
}
