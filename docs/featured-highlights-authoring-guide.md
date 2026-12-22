# Featured Highlights — Authoring Guide

Centred introduction above a row of 4:5 highlight cards (e.g. "Guest Privileges — What every stay includes"). Jira: CAP-135.

## Fields

| Field               | Required | Notes                                                   |
| ------------------- | -------- | ------------------------------------------------------- |
| Block ID            | No       | Anchor id for the block.                                |
| Eyebrow Text        | No       | Small uppercase label; hidden when empty.               |
| Main Heading        | Yes      | Use a line break to split it over two lines.            |
| Section Description | Yes      | Centred paragraph below the heading.                    |
| Highlight Card      | Yes      | Repeatable, up to **10**. Extra cards are not rendered. |

Each **Highlight Card** has: Card Image, Image Alt Text, Card Heading, Card Description.

## Layout

| Viewport            | Cards per view | Behaviour                                         |
| ------------------- | -------------- | ------------------------------------------------- |
| Mobile (< 768px)    | 1              | White arrows over the image and one dot per card. |
| Tablet (768–1199px) | 2              | Arrows outside the images and one dot per card.   |
| Desktop (≥ 1200px)  | 4              | Arrows outside the images and one dot per card.   |

Controls appear only when the cards overflow. Arrows and autoplay advance one card at a time at every width. Selecting a dot takes the shorter route around the loop, so the first and last dots are one step apart.

Use the arrows, drag, swipe horizontally, or scroll with Shift + wheel to change slides. To navigate with the keyboard, tab to the dots and use the arrow keys, Home or End. Vertical swipes scroll the page.

Autoplay advances every five seconds. It pauses on mouse hover, keyboard focus, while dragging and when the block is off screen. Reduced motion disables autoplay. In the Universal Editor, autoplay and looping are disabled so authors can select each original card.

## Entrance animation

The intro fades up once when the block scrolls into view. The first group of cards appears at 80 ms intervals. Each time a card slides into view, its image reveals from bottom to top with a subtle zoom-out while the heading and description fade up.

When a dot skips several positions, every card along the way repeats its entrance in travel order, even on a return trip. Cards that stay in view keep their current state. With `prefers-reduced-motion: reduce`, or if JavaScript fails, all content shows immediately.

## Card hover

On desktop and tablet (768px and wider) with a mouse or trackpad, hovering anywhere on a card zooms its image from 1 to 1.08, centred within the original clipped frame. Hover in and out use 900 ms, no delay, and `cubic-bezier(0.37, 0, 0.63, 1)`; reversing mid-transition continues smoothly from the current scale. Each card becomes hover-ready only after its entrance image scale finishes. A separate inner layer keeps hover zoom independent of the entrance reveal, without changing card dimensions, typography or layout. Touch pointers and reduced motion do not trigger zoom.

Final hover behaviour and motion values still require Design validation against the original prototype.

## Implementation structure

[featured-highlights.ts](../src/blocks/featured-highlights/featured-highlights.ts) orchestrates decoration. The [lib directory](../src/blocks/featured-highlights/lib/) separates authored content decoration, loop clones, entrance reveal, hover, responsive media queries, carousel state, carousel events and pointer/wheel gestures. These modules preserve the same authoring model and runtime entry point.
