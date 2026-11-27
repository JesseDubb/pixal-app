// Shortest-column masonry packer — the one packer every bento-style grid in
// the app shares, so tiles always pack identically (never a second copy).
//
// Place each next item in the column with the smallest accumulated height.
// Heights are unitless (height/width ratios) since every column shares a width —
// pixels cancel out. `dimResolver(item)` returns { width, height }.
export const buildColumns = (items, columnCount, dimResolver) => {
  const columns = Array.from({ length: columnCount }, () => ({ height: 0, items: [] }));
  for (const item of items) {
    let shortest = 0;
    for (let i = 1; i < columnCount; i++) {
      if (columns[i].height < columns[shortest].height) shortest = i;
    }
    const { width, height } = dimResolver(item);
    columns[shortest].items.push(item);
    columns[shortest].height += (height || 1) / (width || 1);
  }
  return columns;
};

// The gallery's page window. The grid mounts a page of tiles and grows by a
// page as the sentinel below the columns scrolls into reach, so opening a
// 2,500-tile history costs one page of DOM and one page of entrance
// animations, not 24,000 nodes and 1,300 animations at once (measured
// 2026-09-10: a wheel tick over the fully mounted grid cost 312 ms and 455
// paint records). Pure so the arithmetic is testable: grows by `page`,
// clamps at `total`, never shrinks - a page once shown stays shown until the
// order changes, which resets to the first page.
export const GALLERY_PAGE = 96;

export const firstPage = (total, page = GALLERY_PAGE) =>
  Math.max(0, Math.min(total, page));

export const pageWindow = (total, shown, page = GALLERY_PAGE) =>
  Math.max(shown, Math.min(total, shown + page));
