/**
 * File storage abstraction (not implemented yet).
 *
 * Audio files are never stored in PostgreSQL. The database only keeps a
 * "reference" string (see Sample.audioFileReference) that points at a file
 * kept by a storage backend. This interface describes what any backend must
 * be able to do, so the rest of the app does not care whether files live on
 * the local disk today or in object storage later.
 *
 * STATUS: there is no implementation and no upload endpoint yet. The
 * reference columns stay empty until a real backend and its tests exist.
 */
export type StoredFile = {
  /** The value saved in the database, for example "samples/<id>/original.wav". */
  reference: string;
  sizeBytes: number;
  mimeType: string;
};

export interface FileStorage {
  /** Saves a file and returns the reference to store in the database. */
  save(input: { key: string; data: Uint8Array; mimeType: string }): Promise<StoredFile>;
  /** Opens a stored file for reading. */
  read(reference: string): Promise<ReadableStream<Uint8Array>>;
  /** Deletes a stored file. Deleting a missing file is not an error. */
  delete(reference: string): Promise<void>;
}
