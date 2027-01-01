import type { Token, TokenDetails } from "../game/Token.ts";

/**
 * The players' characters, kept in this browser from one map to the next, so that a new game
 * starts with as many as there are, by name. Where they stand belongs to the game, and isn't kept.
 */
export class Party {
  private static readonly KEY = "rpg-vtt players";
  private static readonly EXAMPLE: readonly TokenDetails[] = [
    { name: "Player 1", color: "#c8322b", isPlayer: true },
    { name: "Player 2", color: "#2f6fd0", isPlayer: true, move: 5, run: 8 },
  ];

  /** Those last played with, or two to begin with. */
  static get members(): readonly TokenDetails[] {
    const kept = Party.kept;
    return kept && kept.length > 0 ? kept : Party.EXAMPLE;
  }

  /** Whether anybody has been kept yet. */
  static get isKnown(): boolean {
    return Party.kept !== undefined;
  }

  static keep(tokens: readonly Token[]): void {
    // Whether one is hidden belongs to the map it is on.
    const members = tokens.filter(({ details }) => details.isPlayer).map(({ details: { hidden: _, ...details } }) => details);
    try {
      localStorage.setItem(Party.KEY, JSON.stringify(members));
    } catch {
      // the next map starts with those kept before
    }
  }

  private static get kept(): TokenDetails[] | undefined {
    try {
      const kept = JSON.parse(localStorage.getItem(Party.KEY) ?? "null");
      return Array.isArray(kept) ? kept.filter((one) => typeof one?.name === "string" && typeof one.color === "string") : undefined;
    } catch {
      return undefined;
    }
  }
}
