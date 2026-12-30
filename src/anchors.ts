/**
 * Where the rocket finds the page round it, as CSS selectors the host passes in. They are read at use (the elements may come and
 * go), and the object itself is read once: keep it a module constant.
 */
export type RocketAnchors = {
  /** The pill-shaped control the rocket stands on: a press or a resting pointer on it, its box as the pad's surface. */
  pill: string;
  /** The box inside the pill the resting icon is drawn in: where the pad is, and how big. */
  glyph: string;
  /** The countdown's numbers inside the pill, in order 3, 2, 1. */
  count: string;
  /** The catch tower inside the glyph; while it is `display: none` the rocket launches and lands without it. */
  tower: string;
  /** The resting icon's svg: where the fuelling vapor comes off, and what flinches at the pointer. */
  icon: string;
  /** The page's grid: its last column is the gutter the rocket may fly in. */
  grid: string;
  /** Not a selector: the word on the pill, written on the booster cam's picture of it (none: the picture has no word). */
  label?: string;
};

/** What the pad's stage (stage/padStage) looks up inside the pill. The pad's drawn parts it finds by their own `data-pad`. */
export type PadAnchors = Pick<RocketAnchors, 'glyph'> & {
  /** The box round the resting icon. It takes no transform of its own, so the pad can move it with the booster. */
  ship: string;
};
