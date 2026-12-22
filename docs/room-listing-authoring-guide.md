# Room Listing Authoring

The Room Listing block shows accommodation cards with optional category filters, a "Show more" button, and a room comparison tray and overlay. Room data comes from **Content Fragments (CFs)**; the block itself only holds the heading, the folder to read from, and the visible labels.

## How It Works

- Authors create one Content Fragment per room type in a single DAM folder.
- The block is pointed at that folder. Every fragment in it becomes a card.
- Cards and the comparison overlay read the same fragments, so room data is authored once.
- Category filters follow the tags assigned to each fragment.

## Block Properties

Properties are split into three tabs in the Universal Editor.

### List Details

| Field                           | Purpose                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Block ID                        | Optional `id` attribute, usable as an anchor target.                                                   |
| Data Test ID                    | Optional `data-test-id` for QA automation.                                                             |
| Eyebrow                         | Small text above the title.                                                                            |
| Title                           | Rich text. Each paragraph or soft line break renders on its own row, and every second row is indented. |
| Enable Category Filters         | Shows the room type selection bar above the cards. On by default.                                      |
| Room Type Root Tag              | Tag whose direct children become the filters. No default. If empty, no filter bar is shown.            |
| Accommodation Fragments Folder  | **Required.** DAM folder holding the room Content Fragments. Without it, no rooms are listed.          |
| Items Per Page                  | Rooms shown first and revealed on each "Show more" click. Default 6, minimum 1.                        |
| Show More Label                 | Defaults to "Show more".                                                                               |
| Compare Checkbox Label          | Label beside each card's compare checkbox. Defaults to "Compare".                                      |
| All Filter Label                | First filter option. Defaults to "All".                                                                |
| Floor Plan / 360 View / Gallery | Labels of the icon links on the card image. Default to "Floor plan", "360 view" and "Gallery".         |
| Loading Message                 | Shown while rooms load. Defaults to "Loading rooms…".                                                  |
| No Rooms Message                | Shown when there are no rooms, or a filter matches nothing. Defaults to "No rooms are available.".     |
| Rooms Unavailable Message       | Shown when loading rooms fails. Defaults to "Rooms are not available right now.".                      |

### Comparison Tray

The tray appears once a room is selected.

| Field                    | Default                                  |
| ------------------------ | ---------------------------------------- |
| Comparison Tray Heading  | Compare rooms                            |
| Selection Count Text     | `{selected} of {max} selected`           |
| Clear All Label          | Clear all                                |
| Compare Button Label     | Compare (the selected count is appended) |
| Comparison Tray Hint     | Select one more room to compare.         |
| Maximum Selected Tooltip | `You can compare up to {max} rooms`      |

`{selected}` and `{max}` are replaced with the current count and the limit (3 rooms, 2 on mobile).

### Comparison Overlay

| Field                                                                    | Default                           |
| ------------------------------------------------------------------------ | --------------------------------- |
| Overlay Eyebrow                                                          | The block eyebrow, when empty     |
| Overlay Heading                                                          | Compare rooms                     |
| Close Button Label                                                       | Close                             |
| Overlay Selection Count Text                                             | `{selected} of {max} selected`    |
| Empty Slot Label                                                         | Add a room to compare             |
| Room Selector Label                                                      | Select a room                     |
| Remove Button Label                                                      | Remove                            |
| Row Header: Room Type, Size, Guests, Bed, View, Living Space, Highlights | The same words as the field names |

Any label left empty uses its default.

## Room Content Fragment Fields

Each fragment in the folder supplies one card. A fragment without a **title** is skipped.

| Fragment field                                                                  | Used for                                                                                            |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| title                                                                           | Card and overlay title.                                                                             |
| description                                                                     | Card description (plain text).                                                                      |
| carouselImages, carouselImageAltText                                            | Card image carousel and its alt text.                                                               |
| category                                                                        | Tag that decides which filter the room belongs to, and the "Room type" row in the overlay.          |
| specifications: size, guests, view, bed, livingSpace, highlights                | Card specs (size, guests, view) and the overlay comparison rows (all six, plus room type).          |
| reviewLinkType, reviewLinkUrl                                                   | Icon link on the card image. Type is `floorPlan`, `360` or `gallery`; any other type shows no link. |
| availabilityctalabel, availabilityCtaInternalLink / ExternalLink / OpenInNewTab | Primary button. An internal page link wins over the external URL.                                   |
| detailsCtaLabel, detailsCtaInternalLink / ExternalLink / OpenInNewTab           | Secondary text link, with the same link rules.                                                      |

- A CTA with an empty label, or with no link, is **not rendered**. There is no default CTA text.
- Only `http(s)` and same-site links are accepted; other URLs are dropped.
- Publish the fragments before testing the page.

## Category Filters

1. Create tags under one root tag, one tag per room type (for example Villas, Residences).
2. Assign one tag to each fragment's **category** field.
3. In the block, set **Room Type Root Tag** to the root tag and keep **Enable Category Filters** on.

The filter labels use the tag titles. Room types appear in the order the rooms are listed; types with no rooms come last. The filter bar is hidden when filters are disabled or no root tag is set.

## Comparison

- Visitors can tick **Compare** on up to **3** rooms (**2** on mobile). Further checkboxes are disabled and show the Maximum Selected Tooltip text: as a tooltip on desktop, next to the checkbox on tablet and mobile.
- If the window narrows to mobile while 3 rooms are selected, the last one is removed from the comparison.
- The tray shows the selection with **Clear all** and a **Compare** button. With only one room selected it shows the hint instead. On mobile it starts as a bar along the bottom with thumbnails of the selection; the arrow expands it.
- The overlay shows the rooms side by side. Rows whose values differ are shaded. Empty slots offer a room selector, grouped by room type.
- On tablet and mobile each row is a collapsible section: rows whose values differ start open, the others start closed. The overlay eyebrow and the room descriptions are desktop only. On mobile a compact header with the room names stays at the top while scrolling.
- On mobile and tablet the Compare checkbox sits on its own line below the card buttons. On desktop it sits at the right end of that row.

## Editing Notes

- The model fields are read **by position**. Pages authored before fields were added or reordered need to be opened and re-saved in the Universal Editor.
- Do not reorder the fields in `src/blocks/room-listing/_room-listing.json` without updating the matching order in `room-listing.ts` and the tests.
- After changing the model, run `npm run build:json`.
