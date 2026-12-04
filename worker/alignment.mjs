export function alignSpeakers(transcript, turns) {
  const orderedTurns = turns.toSorted((first, second) => first.start - second.start);
  const speakers = new Map();
  let firstTurn = 0;
  return transcript.map(({ start, end, text }) => {
    while (firstTurn < orderedTurns.length && orderedTurns[firstTurn].end <= start) firstTurn++;
    let bestSpeaker;
    let bestOverlap = 0;
    for (let index = firstTurn; index < orderedTurns.length && orderedTurns[index].start < end; index++) {
      const turn = orderedTurns[index];
      const overlap = Math.min(end, turn.end) - Math.max(start, turn.start);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestSpeaker = turn.speaker;
      }
    }
    if (bestSpeaker === undefined) return { speaker: 0, text };
    if (!speakers.has(bestSpeaker)) speakers.set(bestSpeaker, speakers.size + 1);
    return { speaker: speakers.get(bestSpeaker), text };
  });
}
