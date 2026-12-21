# AutoSphere — Design System & UI Style Guide

This document defines the visual design system, layout architecture, typography, color palette, spacing and sizing scales, and component standards for **AutoSphere**. Use this specification as a single source of truth whenever adding features, creating views, or refactoring UI components so the visual language remains consistent across the entire application.

---

## 1. Design Philosophy & Visual Direction

* **Tone & Personality:** Modern, trustworthy, crisp, and mobility-focused—combining high-contrast clarity for vehicle browsing and pricing with calm, structured administrative surfaces for fleet and booking management.
* **Hierarchy First:** Primary actions (search, book, pay, save) stand out clearly against neutral surfaces, while secondary metadata (transmission, seats, fuel type, status badges) stays scannable without visual clutter.
* **Consistency Over Novelty:** Reuse established tokens, spacing steps, radius values, and component patterns across customer and admin views instead of introducing one-off styles.

---

## 2. Color Scheme & Semantic Tokens

Define colors as CSS custom properties (`--color-*`) or theme tokens so themes and adjustments propagate cleanly.

### 2.1 Brand & Accent Colors

| Token | Role | Hex | Usage |
| :--- | :--- | :--- | :--- |
| `--color-brand-primary` | Primary Brand | `#2563EB` | Primary CTAs, active nav indicators, focus rings, key highlights |
| `--color-brand-primary-hover` | Primary Hover | `#1D4ED8` | Hover state for primary buttons and interactive links |
| `--color-brand-primary-subtle` | Primary Tint | `#EFF6FF` | Selected filter pills, active card accents, info callout backgrounds |
| `--color-brand-secondary` | Secondary Accent | `#0F172A` | High-contrast headers, dark badges, primary text anchor |

### 2.2 Neutrals (Surfaces, Borders & Text)

| Token | Role | Hex | Usage |
| :--- | :--- | :--- | :--- |
| `--color-bg-app` | App Canvas | `#F8FAFC` | Main page background behind cards and panels |
| `--color-bg-surface` | Card / Panel Surface | `#FFFFFF` | Vehicle cards, forms, modals, tables, navigation bar |
| `--color-bg-muted` | Subtle Surface | `#F1F5F9` | Table headers, secondary buttons, input fills, skeleton placeholders |
| `--color-border-subtle` | Hairline Border | `#E2E8F0` | Card outlines, dividers, table row borders, input borders |
| `--color-border-strong` | Emphasized Border | `#CBD5E1` | Hover borders on inputs/cards, secondary button outlines |
| `--color-text-primary` | Primary Text | `#0F172A` | Headings, vehicle titles, prices, primary labels |
| `--color-text-secondary` | Secondary Text | `#475569` | Descriptions, subtitles, specification labels |
| `--color-text-muted` | Muted / Helper Text | `#64748B` | Captions, placeholders, timestamps, helper hints |
| `--color-text-inverse` | Inverse Text | `#FFFFFF` | Text on primary/brand or dark status fills |

### 2.3 Semantic & Status Colors

| Token | State | Background | Text / Border | Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--color-success` | Available / Paid / Active | `#ECFDF5` | `#047857` | Available vehicles, `paid` payment status, confirmed/active bookings |
| `--color-warning` | Pending / Limited | `#FFFBEB` | `#B45309` | `pending` payment/booking status, low-availability notices |
| `--color-danger` | Error / Failed / Unavailable | `#FEF2F2` | `#B91C1C` | `failed` payment status, validation errors, delete/cancel actions |
| `--color-info` | Neutral / Informational | `#EFF6FF` | `#1D4ED8` | Informational banners, filter counts, neutral tags |

---

## 3. Typography

### 3.1 Font Families

* **Sans (UI & Body):** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
* **Monospace (IDs, Codes, Prices/Tokens):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` *(use tabular numerals `font-variant-numeric: tabular-nums` on prices, dates, and counts so columns align vertically)*

### 3.2 Type Scale & Line Heights

Use a consistent modular scale (`rem` relative to a `16px` root font size):

| Token | Size | Line Height | Weight | Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--text-xs` | `0.75rem` (`12px`) | `1.33` (`16px`) | `500`–`600` | Badges, tags, micro-labels, helper text |
| `--text-sm` | `0.875rem` (`14px`) | `1.43` (`20px`) | `400`–`500` | Body copy, form labels, table cells, secondary metadata |
| `--text-base` | `1rem` (`16px`) | `1.5` (`24px`) | `400`–`500` | Default paragraph text, inputs, card titles |
| `--text-lg` | `1.125rem` (`18px`) | `1.4` (`25px`) | `600` | Section subheadings, card headers, modal titles |
| `--text-xl` | `1.25rem` (`20px`) | `1.35` (`27px`) | `600`–`700` | Vehicle detail titles, prominent prices, drawer headers |
| `--text-2xl` | `1.5rem` (`24px`) | `1.25` (`30px`) | `700` | Page titles, dashboard headings |
| `--text-3xl` | `1.875rem` (`30px`) | `1.2` (`36px`) | `700` | Hero / primary landing headings |

### 3.3 Text Rules

* Keep body text between `14px` (`--text-sm`) and `16px` (`--text-base`).
* Limit prose blocks or descriptions to a comfortable measure (`60ch`–`70ch` max width).
* Apply `tabular-nums` to daily rates (`pricePerDay`), totals (`totalAmount`), counts, and booking dates.

---

## 4. Spacing, Sizing & Layout Proportions

### 4.1 Spacing Scale (4px Base Unit)

All margins, paddings, and gaps should derive from a `4px` (`0.25rem`) grid:

* `--space-1`: `0.25rem` (`4px`) — Tight icon-to-label gap, badge padding
* `--space-2`: `0.5rem` (`8px`) — Compact element spacing, chip gaps
* `--space-3`: `0.75rem` (`12px`) — Input internal padding, list item spacing
* `--space-4`: `1rem` (`16px`) — Standard card padding, grid/flex gap
* `--space-6`: `1.5rem` (`24px`) — Section padding, modal padding, larger grid gaps
* `--space-8`: `2rem` (`32px`) — Major section vertical rhythm
* `--space-12`: `3rem` (`48px`) — Top-level page vertical spacing

### 4.2 Component & Element Sizes

* **Top Navigation Bar Height:** `64px` (`4rem`), sticky at top (`z-index: 30`).
* **Interactive Controls (Buttons, Inputs, Selects):** Height `40px` (`2.5rem`) default; `36px` (`2.25rem`) for compact/table actions; `44px` (`2.75rem`) for primary hero CTAs.
* **Icons:** `16px` (`w-4 h-4`) inline with text/buttons; `20px` (`w-5 h-5`) in headers/nav; `24px` (`w-6 h-6`) for feature/empty-state icons.
* **Vehicle Card Media:** Consistent aspect ratio (`16 / 10` or `4 / 3`) with `object-cover w-full h-full` so cards in a row share uniform height.
* **Max Content Container Width:** `1280px` (`max-w-7xl`) centered horizontally with `16px` (`px-4`) mobile padding and `24px` (`sm:px-6`) / `32px` (`lg:px-8`) desktop padding.

### 4.3 Border Radius & Elevation

* **Border Radius Tokens:**
  * `--radius-sm`: `6px` — Badges, small tags, compact inputs
  * `--radius-md`: `8px` — Buttons, form inputs, dropdowns, alerts
  * `--radius-lg`: `12px` — Cards, panels, filter bars
  * `--radius-xl`: `16px` — Modals, drawers, featured callouts
  * `--radius-full`: `9999px` — Pills, avatars, status dots
* **Elevation / Shadows:** Keep shadows understated so borders and spacing do the primary structural work:
  * `--shadow-xs`: `0 1px 2px 0 rgba(15, 23, 42, 0.04)` — Subtle buttons and inputs
  * `--shadow-sm`: `0 1px 3px 0 rgba(15, 23, 42, 0.06), 0 1px 2px -1px rgba(15, 23, 42, 0.06)` — Cards at rest
  * `--shadow-md`: `0 4px 12px -2px rgba(15, 23, 42, 0.08), 0 2px 6px -2px rgba(15, 23, 42, 0.04)` — Elevated cards on hover, dropdown menus
  * `--shadow-lg`: `0 12px 28px -4px rgba(15, 23, 42, 0.12), 0 4px 10px -4px rgba(15, 23, 42, 0.06)` — Modals and slide-over panels

---

## 5. Positioning & Layout Architecture

### 5.1 Page Structure & Grid

* **Catalog & Search View:**
  1. Top navigation bar (brand identity, primary links, auth/role actions).
  2. Page header + search & filter bar (keyword search, category, location, fuel type, max daily price).
  3. Responsive multi-column vehicle grid: `1` column on mobile (`< 640px`), `2` columns on tablet (`640px–1023px`), `3` or `4` columns on desktop (`>= 1024px`).
* **Booking & Payment Flow:**
  * Two-column layout on desktop (`>= 1024px`): primary form/summary column (`~7` parts) and sticky booking/price breakdown card (`~5` parts, `top: 80px`), stacking vertically on mobile.
* **Admin Fleet & Booking Views:**
  * Clean tabular or card-list layouts with top action bar (create vehicle, filters/search) and clear action controls (`Edit`, `Delete`, status updates) aligned to the right.

### 5.2 Z-Index Layers

Maintain a predictable stacking order to prevent overlapping bugs:

* `z-10`: Sticky table headers or subtle inline elements
* `z-20`: Sticky booking summary panels / filter bars
* `z-30`: Top navigation bar
* `z-40`: Dropdown menus, popovers, and toast notifications
* `z-50`: Modal backdrops and modal dialogs

---

## 6. Core UI Components & States

### 6.1 Buttons

* **Primary:** `--color-brand-primary` fill, `--color-text-inverse` text, hover `--color-brand-primary-hover`.
* **Secondary:** `--color-bg-surface` fill, `--color-border-strong` border, `--color-text-primary` text, hover `--color-bg-muted`.
* **Danger:** `--color-danger` text/border or solid `#DC2626` for destructive actions (such as deleting a vehicle or cancelling a booking), always paired with confirmation when destructive.
* **Disabled State:** `opacity-50`, `cursor-not-allowed`, pointer events blocked.

### 6.2 Forms & Inputs

* Every input/select must have a visible `<label>` (or accessible label) and clear validation feedback.
* Required vehicle fields (`name`, `brand`, `model`, `category`, `year`, `pricePerDay`, `seats`, `fuelType`, `transmission`, `image`, `available`) should be clearly marked and validated before submission.
* Error messages appear directly below the relevant field or in a dismissible alert banner using `--color-danger` styling.

### 6.3 Status Badges (Bookings & Payments)

* Render booking and payment states (`pending`, `paid`, `failed`, `confirmed`, `cancelled`, `available`) as compact pill badges (`--radius-full`, `--text-xs`, font-weight `600`) mapped to the semantic tokens in Section 2.3.

### 6.4 Empty, Loading & Error States

* **Loading:** Skeleton cards or clean loading indicators matching the target layout dimensions.
* **Empty:** Friendly message explaining why no items matched (e.g., no vehicles match current filters) with a clear reset/action button.
* **Error:** Clear, non-technical message explaining what went wrong and how to retry, avoiding raw stack traces in the UI.

---

## 7. Responsive Breakpoints & Accessibility

* **Breakpoints:**
  * Mobile: `< 640px` (`sm`)
  * Tablet: `640px`–`1023px` (`md` / `lg`)
  * Desktop: `>= 1024px` (`xl`)
* **Keyboard & Focus:** All interactive elements must be keyboard-focusable with a visible focus outline (`2px solid #2563EB`, `2px` offset).
* **Contrast:** Ensure body and interactive text maintain strong contrast against their backgrounds (`>= 4.5:1` for normal text).
* **Images:** Always provide meaningful `alt` text on vehicle images (e.g., `"{brand} {model} ({year})"`).

---

## 8. Change Control Rule for Future Edits

Whenever a new screen, component, or visual tweak is introduced in **AutoSphere**:
1. Prefer existing tokens (`--color-*`, `--text-*`, `--space-*`, `--radius-*`, `--shadow-*`) over hardcoded hex values or arbitrary pixel sizes.
2. If a new token or layout pattern is genuinely needed, add it to this `design.md` file first so all future edits stay consistent.