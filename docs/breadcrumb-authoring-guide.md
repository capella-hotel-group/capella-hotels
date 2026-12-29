# Breadcrumb Authoring

The Breadcrumb shows where the current page sits in the site, for example
`Capella Singapore › Accommodation › Colonial Manor`. The trail is built
automatically from the page path, so authors never type the items.

## Adding the block

Add a **Breadcrumb** component to the section directly below the hero banner.

The trail itself needs no input. The only field is **Background**:

| Option          | Colour    | Use when                                   |
| --------------- | --------- | ------------------------------------------ |
| White (default) | `#ffffff` | The design shows a white breadcrumb        |
| Subtle          | `#f9f6f6` | The design shows the off-white breadcrumb  |
| Light           | `#ece5e3` | The design shows the warm beige breadcrumb |

Pick the colour the page design shows for the breadcrumb. It is not matched
to the section below automatically.

## Where the labels come from

Each item uses the first value that is set on that page's properties:

1. **Breadcrumb Title**: a short label for breadcrumbs only. It does not
   change the page heading.
2. **Title**

If the current page has none of these, its URL name is used (`colonial-manor`
becomes `Colonial Manor`).

If a page's **Title** is written for search engines (for example
"5 Star Hotel in Singapore | Capella Hotel Singapore"), set a short
**Breadcrumb Title** such as "Capella Singapore"; otherwise the full Title
appears in the breadcrumb.

## What visitors see

- The first item is the page at the second level of the URL, for example the
  hotel page `/en/capella-singapore`. If a `/home` page exists below it (for
  example `/singapore/en/home`), the first item links to that home page
  instead. On the first-item page itself, no breadcrumb is shown. To change
  the first item's label, set **Breadcrumb Title** on that page.
- Parent pages are links; the current page is plain text.
- A parent page that is unpublished, deleted or is only a folder is left out,
  so the breadcrumb never links to a missing page. To show a level (for
  example "Offers"), place a real page at that exact path (`.../offers`)
  rather than elsewhere (`.../offers-listing`).
- A label change on a parent page appears in the breadcrumb once that parent
  page is published.
- On mobile, a trail with more than three items shows
  `Top-level page › … › Current page`. Tapping `…` reveals the full trail.

## In the Universal Editor

The breadcrumb shows the same trail as the live site. Where the live site shows
nothing (a top-level page, or a page whose parents are all unpublished or
folders), the editor shows
"Breadcrumb — hidden on this page (top-level page or no published parent pages)"
so the block can still be selected.
