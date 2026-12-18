# Design workflow

Agreed 2026-12-16 for phase one.

The phase-one boards in this folder (the `P1*` files, laid out by `canvas.json`) are the standard way to design. Every new page or feature follows it.

- Design first. Any expected UI change is planned and drawn on the canvas before anyone writes code, including small tweaks.
- One row per page type, in this order: home, cards list, card detail, members list, member page, compare, search, about, changelog, 404/error, then a shared ("全站共用") row for that phase's site-wide components. Each row has a title note. Rules shared by all phases (this workflow, dark-mode mapping, loading/empty/error rule, share-preview rules) live on their own canvas page "設計規則", never inside a phase page.
- Inside a row, boards go left to right: share preview (P1Og<Page>) first, then light, dark, loading, then the other states and interactive pieces of that page. A new board goes into its page's row, never into a free spot elsewhere.
- Every page or feature is delivered as a full set, not just the happy path:
  - light and dark boards (dark from the theme-token recipe; floating panels use surface-raised + border);
  - loading, empty and error states for each element that loads data, images or media (reference boards: P1Loading*, P1LoadingParts);
  - interactive states: menus and dialogs open, hover, keyboard focus, disabled, success and failure feedback;
  - a share preview: OG image in zh/ja/en with the square-crop guide, og:title/og:description for each language, the image format and measured size (cap 300 KB), and whether the image is static or regenerated from data;
  - checked at 390 and 1440 wide before publishing.
- Real content only: game assets and API data checked against api.holodori.net/api/v1; no sketch blocks; label any area with no data as a placeholder.
- Specs live next to the drawing: numbered pins on the board match notes `<board>-spec-N`. When the maintainer decides something, the note says so with the date.
- Discussion: draw alternatives side by side on the board, discuss in canvas comments, recommend one. Once the maintainer decides, delete the rejected variants, write the final spec, then hand it to implementation.
- Adding, removing or resizing boards: re-lay out the canvas as a whole (move later rows so gaps stay even and nothing overlaps; move them back when a board shrinks). Don't squeeze a board into a gap.
- Publishing: update every changed board and canvas.json in this folder together. Tell implementation when a change affects pages already built.
