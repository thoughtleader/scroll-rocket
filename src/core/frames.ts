/**
 * Which frame loop goes first. A browser runs a frame's callbacks in the order they were asked for, so two loops that one scroll wakes go on, for as
 * long as both stay awake, in the order their scroll listeners were added: an accident of which part of the page was up first. Where one loop reads what
 * the other writes (the planet reads whether the rocket is out, the rocket reads where the planet is drawn) that accident is a frame's difference, for
 * the whole flight. So one loop leads (the rocket's) and the others follow: whenever the leader starts from rest, a follower with a frame asked for
 * gives it up and asks again, which puts it behind the leader's. From there each asks for its next frame inside its own, and the order holds.
 * One start takes nothing back: one made by a call of the host's, which may come from inside a frame callback of the host's own, where a follower still
 * to run in that frame would lose it. There the leader sees to the order from its own first frame.
 * Nothing here touches the page: the frame functions are the caller's.
 */
export type FrameHost = { requestAnimationFrame(f: FrameRequestCallback): number; cancelAnimationFrame(id: number): void };

/** A follower's frame, asked for again so that it comes after every frame asked for up to now. `id` 0 (the loop is at rest) stays 0: nothing is woken. */
export const askAgain = (id: number, tick: FrameRequestCallback, host: FrameHost = window): number => {
  if (!id) return 0;
  host.cancelAnimationFrame(id);
  return host.requestAnimationFrame(tick);
};

export function createLead() {
  // inside: the leader's own frame is running; hosted: a call of the host's is under way; owed: a start in one left the followers' frames as they were
  let inside = false, hosted = false, owed = false;
  const after = new Set<{ again: () => void; ran: () => number }>();
  return {
    /** The leader's frame, marked while it runs. `run`'s first argument is the frame's time, as the browser gives it. */
    frame<A extends unknown[]>(run: (...a: A) => void) {
      const frame = (...a: A) => {
        inside = true;
        try { run(...a); } finally {
          inside = false;
          // (after a start of the host's: a follower that has had its turn in this frame has its next one asked for ahead of the leader's, and is asked
          // again, behind it; one still to run in this frame is behind the leader as it is, and asking again would lose it the frame)
          if (owed) { owed = false; for (const f of after) if (f.ran() === a[0]) f.again(); }
        }
      };
      return frame;
    },
    /** Runs a call of the host's: a start from rest inside it takes no follower's frame back. */
    fromHost<R>(call: () => R): R {
      const was = hosted; hosted = true;
      try { return call(); } finally { hosted = was; }
    },
    /**
     * The leader has just asked for a frame from rest. Not from inside its own frame (a launch queued there starts the loop again): the followers' turn
     * in that same frame is still to come, and a frame taken back there would be a frame lost.
     */
    started() {
      if (inside) return;
      if (hosted) owed = true; else for (const f of after) f.again();
    },
    /** `again` asks for the follower's frame again (`askAgain`), `ran` is the time of the last frame it had; followers are told in the order they came. Returns what ends it. */
    follow(again: () => void, ran: () => number) {
      const f = { again, ran };
      after.add(f);
      return () => { after.delete(f); };
    },
  };
}

/** The rocket's loop leads; the planet's and the star field's follow it. */
export const shipFrames = createLead();

/**
 * What one drawing hands another. The star field has a canvas and a loop of its own, and needs two things the planet's drawing knows: the ship as that
 * drawing last had it (where it is, how far its 3D look and its flame are in: the stars gather and brighten round it) and whether something else is going
 * on round the planet (a rare event of the sky waits for that). The planet's drawing says so here while it is up, and takes it back when it goes.
 */
export type ShipDrawn = { x: number; y: number; fo: number; shade: number; bare?: boolean; fl3?: { th: number } };
export type PlanetSays = { rocket: ShipDrawn | null; busy(): boolean };
export const handed: { planet: PlanetSays | null } = { planet: null };
