holodori is an unofficial, multilingual database and player hub for hololive Dreams. The interface is a calm, readable frame around colorful game art: the art and the visitor's chosen member bring the color, the UI stays quiet and dense.

## Content fundamentals

- Write UI copy in the site language (繁體中文, 日本語, English). Game content (card names, skills, songs) follows the game language, which the visitor picks separately.
- Reuse the game's own wording for game concepts (卡片, 綻放, 特訓, 主動技能). Take labels from the game's `LangClientCommon` text before inventing one.
- Sentence case in English; no ALL CAPS except difficulty names (EASY, NORMAL, HARD, EXPERT) as the game writes them.
- Address the reader neutrally ("篩選", "選擇成員"); no exclamation marks, no emoji in UI chrome. Members' own catchphrases appear only as quoted game text.
- Numbers: thousands separators (14,230), percentages with the unit (26%), times as `MM/DD HH:mm` in the visitor's time zone, durations as `m:ss`.
- Empty and error states say what happened and what to do next in one sentence each.

## Member themes

Every page is themed by one member, chosen by the visitor; the default is さくらみこ (`chr-00015`). A theme is generated, never hand-picked:

1. Read the member's official `Character.color1`–`color4` from the game data (MainColor, SubColor1, SubColor2, ButtonColor).
2. Build tonal scales in OKLCH with fixed lightness per step, keeping each color's hue and chroma, so every member's step 600 has the same lightness.
3. Map scales to the semantic tokens below and check contrast at build time; a theme that fails stops the build.
4. Emit one `[data-theme="<character id>"]` block per member for light and dark mode, plus the PrimeVue preset that points at the same variables.

The themes in this system are the default (`light`, `dark` = みこ) and three validation members with extreme colors: Ouro Kronii (very dark color4 `#29297C`), 戌神ころね (very light color4 `#FFBB00`) and 白銀ノエル (near-grey color1). Use them to check any new component.

Rules:

- Use only semantic tokens in components (`surface`, `text`, `action`, …). Never use a member's raw color for text or controls.
- `decor-brand`, `decor-accent-1`, `decor-accent-2` are the member's raw colors for decoration only: motif background, avatar rings, cover blocks, chart series. They carry no contrast guarantee.
- Wrap a fragment in `data-theme="<member>"` to show another member's colors locally (a card tile on a member page, a theme preview). The page frame keeps the visitor's theme.
- Members come and go: derive the theme list from the data. A missing color falls back to color1; a saved theme whose member no longer exists falls back to さくらみこ.
- The theme's motif (`img_chr_motif_icon_default_main_{assetId}` and `_light_main_`) tiles the page background at 4% opacity through `.hd-motif`; it must never reduce text contrast. More theme assets (fan mark, SD art) are optional slots, off by default.

## Color

- Page: `canvas`. Content containers: `surface`. Nested or hovered: `surface-raised`. Inputs, tracks, image placeholders: `surface-sunken`. Header: `header`.
- Text: `text` for body and titles, `text-muted` for metadata, `text-brand` for links, active tabs and highlighted numbers.
- Actions: `action` fill with `on-action` text; hover `action-hover`, pressed `action-active`. Selected-but-not-primary states use `brand-subtle` with an `action` border.
- Borders: `border` for dividers and card outlines; `border-control` for anything you can operate (inputs, checkboxes, outlined buttons).
- Focus: a 2px solid `focus-ring` outline with 2px offset on every focusable element.
- Game colors never change with the theme: difficulties `diff-easy` … `diff-expert`, song categories `song-original` / `song-cover`, attributes `attr-cute` / `attr-pure` / `attr-happy`, with `on-game` text. They are always paired with a label or icon.
- Status: `success`, `warning`, `danger`, `info`, always with a word or icon.

## Typography

- One family: Noto Sans with the JP / TC / SC / KR companions, switched by `lang`. Load from Google Fonts with weights 400, 500, 700.
- Page title `title-1`, section `title-2`, panel heading `heading`, copy `body`, controls and table headers `label`, metadata `caption` (12px minimum). `display` only on the home hero and member pages.
- Stats, levels, scores and rates use `stat` / `stat-sm` with `font-variant-numeric: tabular-nums` so columns line up.
- IDs and asset names use `code`.

## Spacing and layout

- 4px grid: `space-1` … `space-8`. Tile padding `space-3`/`space-4`, grid gap `space-5`, section gap `space-6`.
- Content max width `content-max` (1600px) with `space-4` gutters on mobile and `space-6` on desktop; data grids may use the full width.
- Grids: card tiles `minmax(320px, 1fr)`, song tiles `minmax(240px, 1fr)`; rows inside tiles align across a row with CSS subgrid.
- Breakpoints: 640px (one column, bottom tab bar), 960px (filter grid to two columns, header nav collapses), 1280px.
- Every list page: title → result count → FilterPanel (filters) → FilterPanel (display) → grid.

## Shape, elevation, motion

- Radii: `radius-sm` tags and cells, `radius-md` controls, `radius-lg` cards and panels, `radius-xl` hero, `radius-pill` chips and avatars.
- Elevation: `shadow-1` on resting tiles, `shadow-2` on hover, menus and dialogs. Dark mode relies on surface steps more than shadow.
- Motion is short and functional: 120–150ms color and elevation transitions, tiles lift 2px on hover. Respect `prefers-reduced-motion` (no shimmer, no lift).

## Imagery

- Game art is the hero. Card art is 16:9 (`img_card_full_*`, 640×360 thumbnail in lists) or 256:366 (vertical); jackets are square (640×640 thumbnail). Always lazy-load, reserve the box, show `hd-placeholder` while loading or when missing.
- Never crop faces out of card art; anchor crops with the card's `vertical_anchor_type` / `horizontal_anchor_type`.
- Animated rarity stars are game WebP files; the `★` glyph in `rarity-star` is the fallback only.
- There is no holodori logo mark: the header sets "holo**dori**" in plain type with "dori" in `text-brand`, next to the selected member's icon.

## Iconography

- UI icons: Lucide, 20px, 2px stroke, `currentColor`, named imports. 18px inside small buttons and chips, 16px in post footers.
- Game icons (attribute, stat, item, rarity) come from the game assets and are never redrawn; while missing, show the name as text.
- Icon-only buttons are 44×44 (`touch-target`) with an `aria-label`.

## Components

Actions: Button. Inputs: Chip, SearchField (with checkbox), RangeSlider. Navigation: SiteHeader, Tabs (with segmented control). Layout: FilterPanel. Display: Tag, DataTable. Feedback: EmptyState (with Skeleton). Game data: CardTile, StatBar, DifficultyStrip, SongTile, SkillBlock, EventBanner, DeckCard. Theming: ThemePicker.

Classes live in `components/bundle.css` with the `hd-` prefix; each component's README lists what the page provides. In the Nuxt app these map to PrimeVue components themed by a custom preset that reads the same CSS variables (Button, ToggleButton, Tabs, InputText, Checkbox, Slider, DataTable, Dialog, Skeleton); game components (CardTile, StatBar, DifficultyStrip, SongTile, SkillBlock) are our own Vue components.

Intentional additions beyond the current site: EventBanner, DataTable (gacha rates, ranking borders) and DeckCard (shared decks), needed by the new event, gacha, deck sharing and profile pages.

## Accessibility

- Text reaches 4.5:1 on its grounds in every theme, generated or not; controls, borders that carry meaning and the focus ring reach 3:1.
- Information is never conveyed by color alone: difficulty cells carry names, stars carry labels, status tags carry words.
- Pages render their default content without JavaScript; filters and tools enhance it.
