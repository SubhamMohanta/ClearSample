/**
 * The 24 major and minor keys, written the way samples store them
 * ("D minor", "F# major"). The catalogue's key filter matches the stored
 * value exactly (ignoring case), so the options must use the same spelling.
 */
const NOTES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

export const MUSICAL_KEYS: string[] = NOTES.flatMap((note) => [`${note} major`, `${note} minor`]);
