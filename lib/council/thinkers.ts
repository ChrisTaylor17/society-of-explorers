import { COUNCIL_LIMITS, type CouncilRemark } from './types';

// Public-domain thinkers only. Each line is an AI interpretation, not the person.
export const COUNCIL_THINKERS = [
  {
    id: 'socrates',
    name: 'Socrates',
    line: (note: string) =>
      `An AI interpretation of Socrates, not the historical person, asks what in this line has not been examined: ${note}`,
  },
  {
    id: 'plato',
    name: 'Plato',
    line: (note: string) =>
      `An AI interpretation of Plato, not the historical person, asks what larger form this line is reaching for: ${note}`,
  },
  {
    id: 'aristotle',
    name: 'Aristotle',
    line: (note: string) =>
      `An AI interpretation of Aristotle, not the historical person, looks for one clear distinction in this line: ${note}`,
  },
  {
    id: 'aurelius',
    name: 'Marcus Aurelius',
    line: (note: string) =>
      `An AI interpretation of Marcus Aurelius, not the historical person, asks what part of this line is within the writer's control: ${note}`,
  },
  {
    id: 'augustine',
    name: 'Augustine',
    line: (note: string) =>
      `An AI interpretation of Augustine, not the historical person, asks what this line is aimed at: ${note}`,
  },
  {
    id: 'nietzsche',
    name: 'Nietzsche',
    line: (note: string) =>
      `An AI interpretation of Nietzsche, not the historical person, asks which value this line takes for granted: ${note}`,
  },
] as const;

export const COUNCIL_LABEL = 'AI interpretation' as const;

const OPENING = 'An AI interpretation of ';

export function writeCouncilRemarks(note: string): CouncilRemark[] {
  const line = snippet(note);
  return COUNCIL_THINKERS.map((thinker) => ({
    thinkerId: thinker.id,
    name: thinker.name,
    label: COUNCIL_LABEL,
    body: thinker.line(line),
  }));
}

export function remarksAreLabeled(remarks: CouncilRemark[]): boolean {
  if (remarks.length !== COUNCIL_THINKERS.length) return false;
  return COUNCIL_THINKERS.every((thinker, index) => {
    const remark = remarks[index];
    if (!remark) return false;
    if (remark.thinkerId !== thinker.id || remark.name !== thinker.name || remark.label !== COUNCIL_LABEL) {
      return false;
    }
    if (!remark.body.startsWith(`${OPENING}${thinker.name}, not the historical person`)) return false;
    if (remark.body.includes('\u2014') || remark.body.includes('\u2013')) return false;
    if (remark.body.length > COUNCIL_LIMITS.body) return false;
    return true;
  });
}

function snippet(note: string): string {
  const flat = note
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flat) return 'this note';
  if (flat.length <= 72) return flat;
  return `${flat.slice(0, 69)}...`;
}
