# Featured Highlights — Authoring Guide

Centred introduction above a row of 4:5 highlight cards (e.g. "Guest Privileges — What every stay includes"). Jira: CAP-135.

## Fields

| Field               | Required | Notes                                                   |
| ------------------- | -------- | ------------------------------------------------------- |
| Block ID            | No       | Anchor id for the block.                                |
| Data Test ID        | No       | `data-test-id` for QA automation.                       |
| Eyebrow Text        | No       | Small uppercase label; hidden when empty.               |
| Main Heading        | Yes      | Use a line break to split it over two lines.            |
| Section Description | Yes      | Centred paragraph below the heading.                    |
| Highlight Card      | Yes      | Repeatable, up to **10**. Extra cards are not rendered. |

Each **Highlight Card** has: Card Image, Image Alt Text, Card Heading, Card Description.

## Layout

| Viewport            | Cards per view | Behaviour                                                            |
| ------------------- | -------------- | -------------------------------------------------------------------- |
| Mobile (< 768px)    | 1              | Carousel, one dot per card.                                          |
| Tablet (768–1199px) | 2              | Carousel, steps one card at a time.                                  |
| Desktop (≥ 1200px)  | 4              | 1–4 cards: static row, aligned from the left. More than 4: carousel. |

The carousel behaves like a Swiper slider: mouse and touch drag that follows the pointer, rubber-band resistance past either end, flick to advance, one card per step, horizontal trackpad swipe / mousewheel (or Shift + wheel) where the row follows the swipe and settles on the nearest card, and a notched mouse wheel slides one card per notch, clickable pagination dots (Tab to the dots, then arrow keys / Home / End), and autoplay every 5 s that rewinds to the first card after the last. Vertical swipes keep scrolling the page. Rotation pauses on mouse hover, keyboard focus, while dragging, when the block is off-screen, under reduced motion and in the Universal Editor.

## Entrance animation

Plays once per page load when the block scrolls into view: the intro fades up, then each card's image is revealed bottom-to-top with a subtle zoom-out and its heading and description fade up. Cards entering together are staggered by 80 ms. With `prefers-reduced-motion: reduce`, or if JavaScript fails, all content shows immediately.
