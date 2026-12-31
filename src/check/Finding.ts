/**
 * Something noticed about a room or a scene. "fix": it will get in the way of play.
 * "ask": it may be meant or may be a mistake, and only the maker can tell.
 * "fine": it isn't as the instructions ask, but the app copes, so it is best left alone.
 */
export interface Finding {
  level: "fix" | "ask" | "fine";
  /** What it is, where, and by how much, in plain words. Places are in the room's own axes, in metres. */
  text: string;
}
