# Image Gallery - Author Guide

## What it is

A section with an eyebrow, a multi-line heading and a carousel of three staggered cards (images or videos). Clicking a side card brings it to the centre. Clicking the centre card opens it enlarged in an overlay with previous/next arrows.

## Add the block

1. In the Universal Editor, select a section and choose **Add** > **Image Gallery**.
2. Select the block and fill in the block fields.
3. With the block selected, add one or more **Gallery Items**.

## Block fields

| Field           | Required | Notes                                                                   |
| --------------- | -------- | ----------------------------------------------------------------------- |
| Block ID        | No       | Optional HTML id, e.g. `gallery-main`.                                  |
| Data Test ID    | No       | For test automation only.                                               |
| Eyebrow Heading | No       | Small uppercase text above the heading.                                 |
| Main Heading    | Yes      | Rich text. Use separate lines for a multi-line, centre-aligned heading. |

## Gallery Item fields

| Field                  | Required | Notes                                               |
| ---------------------- | -------- | --------------------------------------------------- |
| Media Type             | Yes      | **Image** or **Video**.                             |
| Gallery Image / Video  | Yes      | Pick the image, or an MP4 when Media Type is Video. |
| Image / Video Alt Text | Yes      | Describes the media for screen readers.             |
| Image Caption          | Yes      | Shown below the centre card and in the overlay.     |

## Tips

- Use at least 3 items so the left, centre and right cards are all filled. Arrows appear when there are 2 or more.
- The first item is the centre card on page load.
- Use landscape images (about 4:3); they are cropped to fit the cards.
- Keep captions short. They sit on one line below the centre card.
- Videos show a play button; they play in the enlarged overlay.
- You can add the block more than once on a page.

## Behaviour

- Cards slide in as the section scrolls into view.
- Hovering a card gently zooms its image.
- Keyboard: Tab to a card, Enter or Space to select or open; left/right arrows move through items; Esc closes the overlay.
