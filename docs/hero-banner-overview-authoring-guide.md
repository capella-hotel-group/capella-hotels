# Hero Banner Overview Authoring

Hero Banner Overview is the full-width introductory banner at the top of an accommodation page. It shows a background image or video with a short label and the page heading centered in the lower part of the banner.

It comes in two variations, chosen with **Floating Bar Variation**:

- **Normal** (default): the banner with its label, heading and brief description.
- **Accommodation**: the banner with a booking bar (dates, guests and a booking button) instead of the brief description. Visitors keep the bar at hand while they scroll down the page.

## Fields

- **Media Type**: Choose **Image** or **Video**. The editor shows only the fields for the selected type. Default is **Image**.
- **Background Asset**: Required. Select the image, or an MP4 video when Media Type is **Video**. The asset is cropped to fill the banner, so keep the subject away from the edges and the lower third, where the text sits.
- **Image Alt Text**: Required for images. Describe the image for visitors using assistive technology.
- **Video Alt Text**: Optional, shown for videos. Describe the video for screen-reader users; leave empty if the video is purely decorative.
- **Mobile Asset**: Optional. An image (Media Type **Image**) or an MP4 (Media Type **Video**) used on screens narrower than 768px, e.g. a portrait crop. It must match the Media Type; if empty, the Background Asset is used everywhere. The image's alt text is shared with the Background Asset.
- **Show Media Overlay**: On by default. Turns the dark gradient over the media on or off. Switch it off only when the media is already dark enough for the white text to stay readable.
- **Floating Bar Variation**: **Normal** (default) or **Accommodation**, see above.
- **Eyebrow Text**: Optional. Short category label above the heading, e.g. "Accommodation". Displayed in capitals. Leave empty to hide the label.
- **Main Heading**: Required. The page title; it is the page's main heading (H1), so use only one Hero Banner Overview per page. Displayed in capitals.
- **Brief Description**: Normal only, and required there. One short paragraph (about 30 words) shown below the heading. With Accommodation the field is hidden in the editor and no description appears on the page.
- **Block ID**: Optional anchor ID, e.g. `rainforest-retreat`.

## Booking bar fields (Accommodation only)

These eight fields appear only when **Floating Bar Variation** is **Accommodation**. If a label is left empty, the page shows its default; on translated pages, replace all the labels so that no English text is shown in the bar or its pop-up panels. Screen readers will still hear a few button names in English (the previous and next month arrows, and the plus and minus buttons for guests); these cannot be changed here.

| Field                             | Default            | Required | Where it appears                                             |
| --------------------------------- | ------------------ | -------- | ------------------------------------------------------------ |
| **Date Selector Label**           | ARRIVAL/DEPARTURE  | Yes      | The date selector, before dates are picked                   |
| **Guest Selector Label (plural)** | GUESTS             | Yes      | The guest selector, after the number, for two or more guests |
| **Guest Label (singular)**        | GUEST              | No       | The guest selector, for one guest                            |
| **Adults Label**                  | Adult              | No       | The guest panel                                              |
| **Children Label**                | Children           | No       | The guest panel                                              |
| **Done Label**                    | Done               | No       | The button that closes a panel                               |
| **Stay Booking CTA Label**        | CHECK AVAILABILITY | Yes      | The booking button                                           |
| **Stay Booking CTA URL**          | (empty)            | Yes      | Where the booking button goes                                |

Keep labels short: long ones are cut off with "…".

### Writing the booking URL

- Enter the full web address, starting with `https://`. An address without it, such as `be.synxis.com` or `/book`, leaves the button inactive.
- Include the hotel in the address, for example `https://be.synxis.com/?hotel=75985` (replace `75985` with your hotel's number). There is no separate hotel field.
- Do not add dates or guest numbers. The page adds them, along with the Capella chain and the page language, from what the visitor picks.

## How the booking bar works

- Visitors start with no dates, 2 adults and 0 children. They can choose up to 6 adults and 3 children.
- The booking button is greyed out until the visitor has picked both an arrival and a departure date, and the booking URL is filled in correctly. It then opens the booking site in the same tab.
- The bar first sits across the bottom edge of the banner (on phones its three parts are stacked).
- Once the visitor scrolls past it, it stays fixed near the bottom of the screen, keeping their choices.
- It hides when the visitor reaches the end of the page content, where the footer appears, and comes back when they scroll up. It does not hide while someone using a keyboard is still working in it.
- While it is fixed to the bottom of the screen, it also hides whenever the room comparison tray, an asset popup or a Booking Search panel is open, and returns when that is closed.
- In the editor, the bar stays in the banner and does not follow you down the page. Check the scrolling behaviour in preview.

## Behaviour

- The banner is at least 620px tall on every screen size and grows if the text needs more room.
- Videos play automatically, muted and looped. A pause/play button in the bottom corner is hidden visually and appears only when a keyboard user tabs to it; visitors who ask their device to reduce motion see the video paused.
- On desktop (1200px and wider) the description is as wide as the heading, so a very short heading also makes the description narrower, but never below 480px.
- The site header overlays the top of the banner; it is not part of this block.
- A banner added to a page through a fragment behaves the same way.

## Before publishing

- For Accommodation, pick two dates and press the booking button in preview: check that it opens the right hotel.
- Check the banner on mobile: long headings wrap onto several lines.
- Make sure the lower part of the image is dark or busy enough not to fight with white text; a gradient is applied automatically unless **Show Media Overlay** is off.
