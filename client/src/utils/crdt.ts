import { generateKeyBetween } from 'fractional-indexing';

export interface Char {
  pos: string;
  char: string;
}

export const applyOperation = (chars: Char[], op: { type: string, position: string, char?: string }): Char[] => {
  const newChars = [...chars];
  if (op.type === 'insert') {
    const newChar = { pos: op.position, char: op.char! };
    let idx = newChars.findIndex(c => c.pos > op.position);
    if (idx === -1) idx = newChars.length;
    
    // Prevent duplicates if already exists (idempotency)
    if (idx > 0 && newChars[idx - 1].pos === op.position) return newChars;
    newChars.splice(idx, 0, newChar);
  } else if (op.type === 'delete') {
    const idx = newChars.findIndex(c => c.pos === op.position);
    if (idx !== -1) newChars.splice(idx, 1);
  }
  return newChars;
};

export const generateInsertPosition = (chars: Char[], index: number): string => {
  const prevPos = index > 0 ? chars[index - 1].pos : null;
  const nextPos = index < chars.length ? chars[index].pos : null;
  try {
    return generateKeyBetween(prevPos, nextPos);
  } catch (err) {
    // Fallback if precision limits are hit (rare in basic usage)
    return generateKeyBetween(prevPos, null) + 'a'; 
  }
};
