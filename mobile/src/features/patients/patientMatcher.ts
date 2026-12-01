/**
 * Suggests which registered patient a voice note is about, from the name the extractor heard and
 * the transcript. It only ORDERS the list — the worker always confirms the patient herself.
 */
export interface MatchCandidate {
  id: string;
  fullName: string;
}

const STOP_WORDS = new Set(['demo', 'fictional', 'sample', 'patient', 'baby', 'of', 'ji', 'garu', 'gari', 'smt', 'shri']);

export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^\p{L}\p{M}]+/u)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

/** Higher score = better match. 0 = no evidence. */
export function scorePatient(p: MatchCandidate, heardName: string | null, transcript: string): number {
  const tokens = nameTokens(p.fullName);
  if (!tokens.length) return 0;
  let score = 0;
  const heard = heardName ? nameTokens(heardName) : [];
  for (const t of tokens) {
    if (heard.includes(t)) score += 3;
    else if (heard.some((h) => h.startsWith(t) || t.startsWith(h))) score += 2; // Kamala / Kamla
  }
  const text = transcript.toLowerCase();
  for (const t of tokens) if (text.includes(t)) score += 1;
  return score;
}

export function rankPatients<T extends MatchCandidate>(patients: T[], heardName: string | null, transcript: string) {
  return patients
    .map((p) => ({ patient: p, score: scorePatient(p, heardName, transcript) }))
    .sort((a, b) => b.score - a.score || a.patient.fullName.localeCompare(b.patient.fullName));
}
