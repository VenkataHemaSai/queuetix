# QueueTix frontend design system

Public discovery, attendee booking and every management role share Vermilion & Sand. Newsreader sets editorial titles, Inter sets labels and controls, and event photography leads the composition. Use the palette and type values in the workspace table below. The base palette in `client/src/styles.css` also reaches portaled controls. Layout accents and shadows live in `client/src/design/workspace-theme.css`.

## Base theme tokens

Use the shared Tailwind theme and CSS variables in `client/src/styles.css`. Shared component spacing and layout variables live in `client/src/design/foundation.css`.

| Purpose           | Tokens and values                                                                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brand and actions | Action #C14308, white text, hover #A63709, pressed #81260F, focus #A73D16. Decorative orange #FF7029.                                                                                          |
| Accent            | `--color-accent` #EA580C for visual details, `--color-accent-ink` #9A3412 for text, `--color-accent-soft` #FFF0E5                                                                              |
| Surfaces and text | Background #FFF7F0, surface #FFFCF9, ink #211B18, muted #695C54, disabled fill #E9DFD6                                                                                                         |
| States            | Paired ink and background tokens for success, warning, error and info. Use the status text alongside the color. Seat state tokens remain distinct from text and action colors.                 |
| Geometry          | `--qt-gutter` for responsive page edges, `--qt-space-section` for editorial rhythm, `--target-height` for 44px controls, panel and control radii, restrained card and floating-surface shadows |
| Motion            | Fast and standard transition tokens. Animate simple state changes and respect reduced motion.                                                                                                  |

Prefer `--font-heading` for headings and `--font-sans` for body and controls. Both variable fonts are self-hosted through Fontsource under the SIL Open Font License. Use 36rem to increase card density, 48rem for wide navigation and split layouts, and 64rem for expanded desktop controls. Retain the legacy booking and management breakpoints while migrating those routes.

## Components and layouts

- `design/components.jsx` provides Button, IconButton, Field, Choice, Container, Heading, Badge, Card, Skeleton, Notification and Breadcrumbs. Use Button for actions and its `to` prop for route navigation. Give icon-only actions a label. Field associates a visible label, optional hint and error with its input, select or textarea. Notification announces state changes without moving focus.
- `design/overlays.jsx` provides the Radix dropdown menu, tabs and tooltip plus native modal and confirmation dialogs. Use a named title and a close affordance for dialogs. Let Radix handle keyboard interaction and focus for account menus and tabs.
- `ui.jsx` remains the shared home for loading, empty, retryable error and pagination states. Pagination can carry listing filters in the URL. `features/events/EventCards.jsx` provides the shared card, grid, carousel and category fallback. Use these on public event collections.
- AppLayout uses public, auth, booking and management contexts with a common header, footer and skip link. Keep one `main#main-content` in each route. Retain route-level role gates even when an action is omitted from navigation. Older seat map, checkout, waiting room, scanner and dashboard styles remain available.
- Use visible keyboard focus, actual links for navigation, native controls when practical, meaningful accessible names and explicit errors. Test 320, 375, 768, 1024 and 1440px, including keyboard and reduced-motion states. Use structural skeletons and measured statuses.

## Discovery and assets

Discovery uses a sticky desktop sidebar and a native mobile filter drawer. The URL carries the committed search, filters, sort and page, and the drawer keeps edits local until Show results. Desktop Location and Date shortcuts focus the corresponding sidebar group. Mobile category shortcuts commit directly and preserve the other filters. Search, city and price changes are debounced. Use the M6.2 server query for result membership and React Query's request signal when switching queries. Where a response has more pages, label the count as the number on that page. Price filters and sorting use one currency. Date shortcuts resolve into explicit viewer-local dates in the URL.

Event cards use a wide landscape cover, a compact category label, accessible save control, event status, venue time, place and configured starting price. The title opens event details. Soft shade and a small crop zoom are limited to pointer hover with motion enabled. If a photo is missing or fails, show the labeled local category artwork. Place the category, sale state, demo label and save button over the image with independent contrast. Carousels use native scrolling, labeled controls and arrow-key scrolling on the focused rail. They never autoplay.

The home hero pairs a two-tone serif headline with a tilted photograph. Link the floating caption to an explicitly featured event only when its managed cover loads. Otherwise show the decorative concert image without a caption. Mobile puts the scrollable category rail above the photo. The rest of the page draws from published, upcoming and explicitly featured events, and omits optional collections with no matches. Recently viewed stores up to four public event IDs locally and refetches their public details.

Event detail uses a native photo dialog, venue and viewer time, organizer information, the configured prices, and the existing server-clock sale state. On small screens, its booking CTA docks at the bottom with page clearance. On wide screens, the sticky ticket card overlaps the lower edge of the panoramic gallery. Keep thumbnails and the gallery launcher over the photo. Both layouts use the same link into the waiting room or eligible existing booking. Keep authentication and session redirects in the existing auth flow.

The ticket mark and eight category images are original QueueTix assets. The fallback hero and discovery banner use a decorative generated concert scene. The original responsive WebP files live in `client/public/images`. The display and interface fonts are served locally.

Keep the hero warm cream, its proximity-sensitive mesh soft orange, and reserve stronger color for photography and the primary action. Category and event artwork use flat tints, simple icons and soft borders. The decorative hero mesh belongs behind the copy. `HeroParticles.jsx` exposes a particle cap, speed in CSS pixels per second, connection distance and mouse influence radius. Reduced-motion and low-memory devices get a still frame. The static artwork covers environments without canvas support.

The homepage hero was created from this brief.

> Photorealistic natural editorial hero photo for a premium event discovery website, landscape 3:2. Wide candid view from the audience of an anonymous outdoor evening concert at blue hour. Layered close and mid-distance silhouettes across the lower third, one or two raised hands naturally, richly textured amber beams and warm coral stage lights against deep inky indigo sky and soft atmospheric haze. The main lights sit slightly right of center, framed close enough to look compelling at a narrow mobile crop. Film grain used sparingly, photographic contrast, photoreal human scale, energetic and timeless. This is a generic unbranded venue mood image, no recognizable musicians or prominent faces, no signage, no typography, no logos, no poster or UI.

## Dependency decisions

Tailwind CSS v4 and the React/Vite toolchain are retained. Selective Radix primitives follow the component-owned approach used by shadcn/ui without a generator or a theme reset. Lucide supplies consistent interface icons. CSS covers the current interactions and the existing operations charts remain in use, so Motion and Recharts are deferred. Fontsource keeps runtime fonts local. [Radix primitives](https://www.radix-ui.com/primitives) · [shadcn/ui for Vite](https://ui.shadcn.com/docs/installation/vite) · [Lucide React](https://lucide.dev/guide/react)

M6.3 browser captures use original fixture photography and disposable demo data. The contact sheet and its provenance are in the ignored `.cache/qa-m6.3/assets/` directory. Shipped event photos come from managed event uploads.

## Booking and tickets

Booking uses a compact ticket wordmark, a back link and numbered steps. Highlight the current step. On the waiting-room and seating pages, pair the real event cover with a charcoal panel containing the title, category, date and venue. Show the approximate queue position and connection state reported by the service. The sale, admission and reservation countdowns use their existing server deadlines.

On desktop the seating workspace takes about 70% of the width. Place the stage, rows and aisles beside the guide, with the photographic reservation summary in the other column. On mobile, keep map controls first, then the map, then the legend. The bottom action shows the selection or the active reservation and links to its details. Keep safe-area clearance. Map and list views use the same inventory and selection. Preserve cinema, bus and concert geometry, keyboard selection, fit, zoom and pan. Use marks and borders alongside colors for seat states.

Checkout pairs payment status, amount and deadline with a photographic receipt and itemized seat prices. Use the configured payment provider and display confirmation only for a paid order. A digital ticket pairs the photograph, event and seat information with a separated entry stub. Keep the signed QR black on white with its four-module margin. The downloadable PDF uses a portable serif title, vermilion accent and the same signed payload. Store fixture ticket images and PDFs only in the ignored QA directory.

## Organizer workspace

The organizer workspace uses **Vermilion & Sand**. The charcoal rail, ticket wordmark, account menu and mobile drawer are shared by management routes. The organizer overview, event builder, photo manager and profile editor use the new presentation.

| Role                 | Workspace token or value                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and actions | Vermilion #E84B27, bright orange #FF7029, action #C14308, hover #A63709, focus #A73D16                                                                                        |
| Surfaces             | Charcoal rail #29221F, cream canvas #FFF7F0, warm white #FFFCF9, peach #FCE1CF, border #E7D8CC                                                                                |
| Type                 | Ink #211B18, secondary #695C54. Self-hosted Newsreader 600/700 for page titles, figures and selected headings. Inter for reading, forms and navigation. Both use SIL OFL 1.1. |
| Inventory            | Sold #EC562A, held #FFAE74, available #F2CDAB. Each swatch has a label, count and share of measured inventory.                                                                |
| Geometry and motion  | 232px desktop rail, 32px desktop content inset, 16px panel radius, warm card shadows and localized action glow. The 180ms interaction token respects reduced motion.          |

Workspace tokens live in `client/src/design/workspace-theme.css`. The ticket symbol is original project artwork. Its wordmark uses the shared product configuration. Navigation follows the signed-in role and retains authorization at the route and API.

The overview presents counts for the returned catalogue page. Both analytical panels follow the selected published event and its 15-second Operations query. A partial inventory keeps known figures visible and suppresses the donut and percentages. The dedicated report retains the full metrics and integrity action.

Catalogue cards use uploaded photos or labeled category artwork. Grid and list share search, status, sale schedule, pagination and authorized actions. List badges occupy a separate row beside or below the thumbnail. The organizer account uses the signed-in identity. Fixture photography stays in local evidence.

The builder keeps unsaved fields across its five steps and uses a private URL for draft review. Validate an entire draft before saving. Attach photos after the draft exists, and publish only the saved revision reviewed by the organizer. The seating preview uses the shared cinema, bus and concert templates and their actual seat counts. The template fixes rows, aisles, sections and tier placement. Organizers choose the template and set tier prices before publication.

Photo controls use the same upload endpoint for file-picker and drop interactions. Preserve existing assets if an upload fails. Editing alternative text, replacing a gallery photo in place and ordering photos use event-scoped revision checks. Show a text alternative for the photo preview and report transfer progress, validation and save outcomes.

## Administration, Operations and scanning

Administration lists published events using the existing Operations scope. Overview counts refer to the returned page. Event controls link to public preview, image management, featuring, the existing organizer profile editor when an event has one, and assignment or removal of existing staff accounts. Staff can share their own account ID from the scanner. Keep authorization at both the route and API.

The Operations banner identifies the selected event, venue and configured capacity. A KPI strip and grouped panels show queue and hold counts, seat inventory, order outcomes, admission history and integrity. The inventory bar uses stored available, held and sold counts. Reclaimable seats remain a subset of held seats. Keep the numerical legend and the admission table with their charts. Render a missing count as Unavailable and a measured zero as 0. Keep measurement and integrity timestamps visible, including a distinct last completed check after an error.

The simulator has a separate admin route and an explicit simulation label. Show the worker phase and joined count, recorded queue rounds, measured order and ticket results, and cleanup state. Report run duration from its stored start and finish. A missing result remains unavailable. The scanner keeps the event selector, camera, manual code and latest result together, and only confirms a redemption after the server accepts it. For wrong-event codes, show the existing invalid-ticket result and advise checking the selected event.

## Final visual decisions

On the event Operations page, keep the link back to the event list visible during loading and after a failed request. Show event-specific shortcuts once an authorized snapshot is available. The queue count, admission chart labels and inventory legend should remain readable at phone widths.

Use decorative orange for chart and camera accents. Enabled primary buttons use the accessible action fill and a warm shadow (8px vertical offset, 24px blur, 28% orange). Hover increases those values to 10px, 30px and 36%. Disabled actions have no glow. Use the darker hover ink on peach selected controls. Seat feedback uses a 160ms transition and navigation uses 170ms. Both honor reduced motion.

The eight WebP files in `client/public/images/categories/` are crops of an original generated editorial contact sheet created for QueueTix. They depict generic category subjects, with no third-party photos, posters or licensed stock. The app serves them locally and labels them “Category artwork”. Categories without a matching image use the original ticket mark. See the asset notice beside the images.

Group wallet tickets by order within each returned results page. Show the event once per group. Keep each seat, redemption status, signed QR, detail link and authenticated PDF action separate. Printed tickets use a small ticket mark, serif title and perforation rules around the QR area. Camera checks use a synthetic video fixture during local verification.
