import { moveInstrumentation } from '@/app/scripts.js';

export default function decorate(block: HTMLElement): void {
  const rows = [...block.children];
  const blockId = block.querySelector('[data-aue-prop="id"]')?.textContent?.trim();
  if (blockId) block.id = blockId;

  block.setAttribute('data-testid', 'text-with-image');

  const getRowText = (row?: Element | null) =>
    row?.firstElementChild?.textContent?.trim() || row?.textContent?.trim() || '';
  const getField = (name: string): Element | null => block.querySelector(`[data-aue-prop="${name}"]`);
  const getFieldText = (name: string): string => getField(name)?.textContent?.trim() || '';
  const variationText =
    getFieldText('variation') ||
    rows
      .find((row) => {
        const value = getRowText(row);
        return value === 'little-stars' || value === 'gift-card';
      })
      ?.firstElementChild?.textContent?.trim() ||
    '';

  // Block options arrive as classes; in UE they may also show in the classes field (comma/space separated)
  const classesFieldValues = (block.querySelector('[data-aue-prop="classes"]')?.textContent ?? '')
    .split(/[\s,]+/)
    .filter(Boolean);
  const hasOption = (name: string) => block.classList.contains(name) || classesFieldValues.includes(name);

  const resolvedLayout = hasOption('image-left') ? 'image-left' : 'image-right';
  const resolvedVariant = variationText === 'gift-card' ? 'gift-card' : 'little-stars';
  const linkImage = !hasOption('noimagelink');

  block.classList.remove('image-left', 'image-right', 'little-stars', 'gift-card');
  block.classList.add(resolvedLayout, resolvedVariant);

  const eyebrowField = getField('eyebrow');
  const titleField = getField('title');
  const descriptionField = getField('description');
  const eyebrowSource = eyebrowField || rows[0]?.firstElementChild || null;
  const titleSource = titleField || rows[1]?.firstElementChild || null;
  const titleParagraphs = titleSource ? [...titleSource.querySelectorAll('p')] : [];
  const titleLines = titleParagraphs.length > 0 ? titleParagraphs : titleSource ? [titleSource] : [];
  const titleText = titleSource?.textContent?.trim() || '';
  const eyebrowText = eyebrowSource?.textContent?.trim() || '';
  const descriptionEl = descriptionField || rows[2]?.firstElementChild || null;

  const pictureRows = rows.filter((row) => row.querySelector('picture'));
  const pictureEl = getField('image')?.querySelector('picture') || pictureRows[0]?.querySelector('picture');
  const desktopImg = pictureEl?.querySelector('img');
  const altText = desktopImg?.getAttribute('alt') || '';
  const mobileField = getField('imageMobile');
  const mobileAssetRow = mobileField?.closest('div') || pictureRows[1];
  const mobilePictureEl = mobileField?.querySelector('picture') || mobileAssetRow?.querySelector('picture');
  const mobileImg = mobilePictureEl?.querySelector('img');
  const mobileSource = mobilePictureEl?.querySelector('source');
  const mobileAsset = mobileAssetRow?.querySelector('img, a[href]');
  const mobileSrc =
    mobileSource?.getAttribute('srcset') ||
    mobileImg?.getAttribute('src') ||
    mobileAsset?.getAttribute('src') ||
    mobileAsset?.getAttribute('href') ||
    mobileAssetRow?.textContent?.trim();
  const mobileAltText = mobileImg?.getAttribute('alt') || '';
  const responsiveAltText = mobileAltText || altText;

  const ctaGroup =
    getField('cta_link')?.closest('div') || rows.find((row) => row.querySelector('a'))?.firstElementChild;
  const ctaLinkEl = ctaGroup?.querySelector('a');
  const ctaHref = ctaLinkEl?.getAttribute('href') || getFieldText('cta_link');
  const ctaTextEl = [...(ctaGroup?.children || [])].find((element) => !element.querySelector('a'));
  const ctaText = ctaTextEl?.textContent?.trim() || getFieldText('cta') || '';
  const openInNewTab =
    [...(ctaGroup?.children || [])].some((element) => element.textContent?.trim().toLowerCase() === 'true') ||
    getFieldText('cta_openInNewTab').toLowerCase() === 'true';

  // gift-card has no image/imageMobile fields, so pictureEl/mobileAssetRow fall back to
  // pictureRows[0]/[1] — the gift-card layer pictures themselves. Mutating pictureEl here
  // would corrupt the first gift-card layer's image with the second layer's mobile source.
  if (pictureEl && resolvedVariant !== 'gift-card') {
    const responsiveImageQuery = window.matchMedia('(max-width: 767px)');
    const updateAltText = () => {
      if (desktopImg) {
        desktopImg.alt = responsiveImageQuery.matches ? responsiveAltText : altText;
      }
    };
    updateAltText();

    if (mobilePictureEl) {
      if (mobileSrc) {
        const source = document.createElement('source');
        source.media = '(max-width: 767px)';
        source.srcset = mobileSrc;
        pictureEl.prepend(source);
      }
      responsiveImageQuery.addEventListener('change', updateAltText);
    }
  }

  const textCol = document.createElement('div');
  textCol.className = 'text-col';

  if (eyebrowText) {
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = eyebrowText;
    if (eyebrowSource) moveInstrumentation(eyebrowSource, eyebrow);
    textCol.append(eyebrow);
  }

  if (titleText) {
    const lines = titleLines.filter((line) => line.textContent?.trim());

    const seoHeading = document.createElement('h2');
    seoHeading.className = 'text-with-image-seo-heading';
    seoHeading.textContent = lines.map((line) => line.textContent?.trim()).join(' ');
    textCol.append(seoHeading);

    // The SEO heading above carries the same text for assistive tech, so don't announce it twice
    const title = document.createElement('p');
    title.className = 'title';
    title.setAttribute('aria-hidden', 'true');
    lines.forEach((line, index) => {
      if (index > 0) title.append(document.createElement('br'));
      title.append(...line.childNodes);
    });
    if (titleSource) moveInstrumentation(titleSource, title);
    textCol.append(title);
  }

  const desc = document.createElement('div');
  desc.className = 'description';

  if (descriptionEl) {
    moveInstrumentation(descriptionEl, desc);
    desc.append(...descriptionEl.childNodes);
  }

  textCol.append(desc);

  if (ctaHref && ctaText) {
    const cta = document.createElement('a');
    cta.className = 'cta-link';
    cta.href = ctaHref;
    cta.textContent = ctaText;
    cta.setAttribute('data-testid', 'text-with-image-cta');
    if (openInNewTab) cta.target = '_blank';
    textCol.append(cta);
  }

  const imageCol = document.createElement('div');
  imageCol.className = 'image-col';

  if (resolvedVariant === 'gift-card') {
    const stack = document.createElement('div');
    stack.className = 'gift-card-stack';

    const giftCardRows: { row: Element; altField: string }[] = [];
    ['image1', 'image2', 'image3'].forEach((field) => {
      const row = getField(field)?.closest('div');
      if (row?.querySelector('picture')) giftCardRows.push({ row, altField: `${field}Alt` });
    });
    const layerRows = giftCardRows.length
      ? giftCardRows
      : pictureRows.slice(0, 3).map((row, index) => ({ row, altField: `image${index + 1}Alt` }));
    if (layerRows.length > 0) {
      stack.classList.add(`gift-card-count-${layerRows.length}`);

      layerRows.forEach(({ row, altField }) => {
        const layer = document.createElement('div');
        layer.className = 'gift-card-layer';

        const rowPicture = row.querySelector('picture');
        const rowImg = rowPicture?.querySelector('img') || row.querySelector('img');
        const cardAlt = getFieldText(altField) || rowImg?.getAttribute('alt') || '';

        if (rowPicture) {
          const cardPicture = rowPicture.cloneNode(true) as HTMLPictureElement;
          const cardImg = cardPicture.querySelector('img');
          if (cardImg) cardImg.alt = cardAlt;
          layer.append(cardPicture);
          moveInstrumentation(rowPicture, cardPicture);
        }

        stack.append(layer);
      });

      stack.addEventListener('pointerover', (event) => {
        const layer = (event.target as Element | null)?.closest?.('.gift-card-layer');
        if (!layer || !stack.contains(layer) || layer.classList.contains('is-raised')) return;
        stack.querySelector('.gift-card-layer.is-raised')?.classList.remove('is-raised');
        layer.classList.add('is-raised');
      });

      imageCol.append(stack);
    }
  } else if (pictureEl) {
    imageCol.append(pictureEl);
  }

  const hasImage = imageCol.hasChildNodes();
  if (!hasImage) block.classList.add('no-image');

  if (hasImage && ctaHref && linkImage) {
    const imageLink = document.createElement('a');
    imageLink.className = 'image-link';
    imageLink.href = ctaHref;
    // Otherwise the name is every card's alt text concatenated; its purpose is the CTA's.
    if (ctaText) imageLink.setAttribute('aria-label', ctaText);
    imageLink.setAttribute('data-testid', 'text-with-image-image-link');
    if (openInNewTab) imageLink.target = '_blank';
    imageLink.append(...imageCol.childNodes);
    imageCol.append(imageLink);
  }

  block.replaceChildren(textCol);
  if (hasImage) block.append(imageCol);
}
