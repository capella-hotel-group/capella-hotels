# Hero Banner Overview Authoring

Hero Banner Overview is the full-width introductory banner at the top of an accommodation page. It shows a background image or video with a short label, the page heading and a brief description centered in the lower part of the banner.

## Fields

- **Media Type**: Choose **Image** or **Video**. The editor shows only the fields for the selected type. Default is **Image**.
- **Background Asset**: Required. Select the image, or an MP4 video when Media Type is **Video**. The asset is cropped to fill the banner, so keep the subject away from the edges and the lower third, where the text sits.
- **Image Alt Text**: Required for images. Describe the image for visitors using assistive technology.
- **Video Alt Text**: Optional, shown for videos. Describe the video for screen-reader users; leave empty if the video is purely decorative.
- **Mobile Asset**: Optional. An image (Media Type **Image**) or an MP4 (Media Type **Video**) used on screens narrower than 768px, e.g. a portrait crop. It must match the Media Type; if empty, the Background Asset is used everywhere. The image's alt text is shared with the Background Asset.
- **Show Media Overlay**: On by default. Turns the dark gradient over the media on or off. Switch it off only when the media is already dark enough for the white text to stay readable.
- **Eyebrow Text**: Optional. Short category label above the heading, e.g. "Accommodation". Displayed in capitals. Leave empty to hide the label.
- **Main Heading**: Required. The page title; it is the page's main heading (H1), so use only one Hero Banner Overview per page. Displayed in capitals.
- **Brief Description**: Required. One short paragraph (about 30 words) shown below the heading.
- **Block ID**: Optional anchor ID, e.g. `rainforest-retreat`.
- **Data Test ID**: Optional, for QA automation.

## Behaviour

- The banner is at least 620px tall on every screen size and grows if the text needs more room.
- Videos play automatically, muted and looped. A pause/play button in the bottom corner is hidden visually and appears only when a keyboard user tabs to it; visitors who ask their device to reduce motion see the video paused.
- On desktop (1200px and wider) the description is as wide as the heading, so a very short heading also makes the description narrower, but never below 480px.
- The site header overlays the top of the banner; it is not part of this block.

## Before publishing

- Check the banner on mobile: long headings wrap onto several lines.
- Make sure the lower part of the image is dark or busy enough not to fight with white text; a gradient is applied automatically unless **Show Media Overlay** is off.
