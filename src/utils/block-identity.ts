interface BlockIdentityOptions {
  /** number of rows the model emits after the identity rows, items excluded */
  contentRows: number;
  /** block-scoped class that hides the consumed rows; omit when the block rebuilds its DOM */
  hiddenClass?: string;
}

const IDENTITY_ROW_COUNT = 2;

/**
 * Applies the identity rows a block model starts with: `id` (row 0) and, in legacy models
 * only, `dataTestId` (row 1). New models must not add `dataTestId`; test IDs are assigned
 * in code. The split is measured from the tail, so models with one or two identity rows,
 * and content authored before a field was added or removed, still line up. Identity rows
 * are hidden instead of removed so the Universal Editor keeps them selectable in the
 * content tree.
 * @returns the remaining rows, i.e. the block's actual content rows
 */
export function applyBlockIdentity(
  block: HTMLElement,
  rows: HTMLElement[],
  { contentRows, hiddenClass }: BlockIdentityOptions,
): HTMLElement[] {
  const identityCount = Math.min(Math.max(rows.length - contentRows, 0), IDENTITY_ROW_COUNT);
  const identityRows = rows.slice(0, identityCount);
  const [idRow, testIdRow] = identityRows;

  const blockId = idRow?.textContent?.trim().replace(/^#/, '');
  if (blockId) block.id = blockId;

  const testId = testIdRow?.textContent?.trim();
  if (testId) block.dataset.testId = testId;

  if (hiddenClass) identityRows.forEach((row) => row.classList.add(hiddenClass));

  return rows.slice(identityCount);
}
