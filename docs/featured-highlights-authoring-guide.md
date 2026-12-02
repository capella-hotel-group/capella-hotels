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

| Viewport            | Cards per view | Behaviour                                                                              |
| ------------------- | -------------- | -------------------------------------------------------------------------------------- |
| Mobile (< 768px)    | 1              | Carousel, one dot per card.                                                            |
| Tablet (768–1199px) | 2              | Carousel, one dot per card.                                                            |
| Desktop (≥ 1200px)  | 4              | 1–4 cards: static row, aligned from the left. More than 4: carousel, one dot per card. |

The carousel behaves like a Swiper slider in loop mode: the row never rewinds, it keeps moving the same way past the last card back to the first (and from the first back to the last), so every card can lead the row. Mouse and touch drag follows the pointer, flick to advance, one card per step, horizontal trackpad swipe / mousewheel (or Shift + wheel) where the row follows the swipe and settles on the nearest card, and a notched mouse wheel slides one card per notch, clickable pagination dots (Tab to the dots, then arrow keys / Home / End), and autoplay every 5 s that continues from the last card on to the first. Vertical swipes keep scrolling the page. Rotation pauses on mouse hover, keyboard focus, while dragging, when the block is off-screen, under reduced motion and in the Universal Editor. In the Universal Editor the row does not loop, so authors only ever see and select the real cards.

## Entrance animation

Plays once per page load when the block scrolls into view: the intro fades up, then each card's image is revealed bottom-to-top with a subtle zoom-out and its heading and description fade up. Cards entering together are staggered by 80 ms. With `prefers-reduced-motion: reduce`, or if JavaScript fails, all content shows immediately.

## Card hover

On desktop and tablet (768px and wider) with a mouse or trackpad, hovering anywhere on a card zooms its image from 1 to 1.08, centred within the original clipped frame. Hover in and out use 900 ms, no delay, and `cubic-bezier(0.37, 0, 0.63, 1)`; reversing mid-transition continues smoothly from the current scale. Each card becomes hover-ready only after its entrance image scale finishes. A separate inner layer keeps hover zoom independent of the entrance reveal, without changing card dimensions, typography or layout. Touch pointers and reduced motion do not trigger zoom.

Final hover behaviour and motion values still require Design validation against the original prototype.

## Implementation structure

[featured-highlights.ts](../src/blocks/featured-highlights/featured-highlights.ts) orchestrates decoration. The [lib directory](../src/blocks/featured-highlights/lib/) separates authored content decoration, loop clones, entrance reveal, hover, responsive media queries, carousel state, carousel events and pointer/wheel gestures. These modules preserve the same authoring model and runtime entry point.
