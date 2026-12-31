/**
 * How much of the flame's looks by setting and of the engines' cooling glow is drawn (1 as shipped, 0 off), how many times the pack's two
 * thirds of a second that glow is held (`coolHold`) and how much of the flame's colour it starts in (`coolTint`, 0: white throughout), and
 * how strong the ink line round the small booster is (`keyline`, 0: none), as core/tune last read them from the page's custom properties.
 * The flame and the booster are handed their frames by code that does not know the tune, so they read them here.
 */
export const looks = { flame: 1, cooling: 1, coolHold: 2.4, coolTint: 0.8, keyline: 0.6 };
