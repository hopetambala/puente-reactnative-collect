export const BAR_HEIGHT = 56;
export const BAR_TOP_PADDING = 8;
const BAR_BOTTOM_MARGIN = 10;

export const getBarBottomPadding = (bottomInset) =>
  (bottomInset || 8) + BAR_BOTTOM_MARGIN;

/** How far up from the bottom of the screen the tab bar reaches. */
export const getTabBarHeight = (bottomInset) =>
  BAR_TOP_PADDING + BAR_HEIGHT + getBarBottomPadding(bottomInset);
