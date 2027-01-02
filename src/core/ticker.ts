// A timer that rests with the page. It has a file of its own: the planet is in a page's first code and the stars load apart from the flight, and this is all either needs of what the flight's air uses.

/**
 * `tick` every `ms`, with no timer at all while the tab is hidden or motion is reduced: the two events bring it back. `onMotion` hears each change
 * of the motion setting, before the timer starts or after it stops. Returns what ends it for good.
 */
export function quietTicker(tick: () => void, ms: number, doc: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>, calm: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>, onMotion: (reduced: boolean) => void) {
  let timer: ReturnType<typeof setInterval> | undefined;
  const set = () => {
    const rest = doc.hidden || calm.matches;
    if (rest && timer !== undefined) { clearInterval(timer); timer = undefined; }
    else if (!rest && timer === undefined) timer = setInterval(tick, ms);
  };
  const motion = () => { onMotion(calm.matches); set(); };
  doc.addEventListener('visibilitychange', set);
  calm.addEventListener('change', motion);
  set();
  return () => { doc.removeEventListener('visibilitychange', set); calm.removeEventListener('change', motion); clearInterval(timer); timer = undefined; };
}
