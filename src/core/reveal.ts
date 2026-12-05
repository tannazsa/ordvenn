// Which card's answer is showing on the flashcard screen, and the time
// captured when it was revealed. A reveal belongs to one card and one state
// of the log: it is void as soon as the card shown changes or any event is
// added (grade, "known", Undo, import), so a card always starts hidden with a
// fresh reveal time that is not earlier than the log.

export interface Reveal {
  /** wordId|direction of the card that was revealed. */
  cardId: string;
  /** Review time captured at reveal (see reviewTimestamp). */
  at: number;
  /** Number of events in the log when it was revealed. */
  eventCount: number;
}

/** The reveal time if `reveal` still applies to the card shown now, else null (answer hidden). */
export function activeRevealAt(reveal: Reveal | null, cardId: string | null, eventCount: number): number | null {
  if (!reveal || cardId === null) return null;
  return reveal.cardId === cardId && reveal.eventCount === eventCount ? reveal.at : null;
}
