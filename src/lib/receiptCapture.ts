export const CAPTURE_MAX_FILES = 5;
export const CAPTURE_MAX_BYTES = 10 * 1024 * 1024;
export const CAPTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function validateCaptureBatch(files: readonly Pick<File, "name" | "size" | "type">[]): void {
  if (files.length < 1 || files.length > CAPTURE_MAX_FILES) {
    throw new Error("Choose between 1 and 5 receipt images per batch");
  }
  for (const file of files) {
    if (!CAPTURE_TYPES.includes(file.type) || file.size <= 0 || file.size > CAPTURE_MAX_BYTES) {
      throw new Error("Each receipt must be a JPEG, PNG or WebP image up to 10 MB");
    }
  }
}

export type CaptureOutcome<T> = { index: number; status: "saved"; value: T }
  | { index: number; status: "failed"; message: string }
  | { index: number; status: "skipped"; message: string };

export class CapturePause extends Error {}

export async function processCaptureBatch<F, T>(
  files: readonly F[],
  extract: (file: F) => Promise<T>,
  canContinue: () => boolean,
  onOutcome: (outcome: CaptureOutcome<T>) => void,
): Promise<CaptureOutcome<T>[]> {
  const outcomes: CaptureOutcome<T>[] = [];
  let paused = false;
  for (let index = 0; index < files.length; index++) {
    let outcome: CaptureOutcome<T>;
    if (paused || !canContinue()) {
      outcome = { index, status: "skipped", message: "Batch paused; verify saved receipts before resubmitting." };
    } else {
      try {
        outcome = { index, status: "saved", value: await extract(files[index]) };
      } catch (error) {
        if (error instanceof CapturePause) paused = true;
        outcome = { index, status: "failed", message: error instanceof Error ? error.message : "Extraction unavailable" };
      }
    }
    outcomes.push(outcome);
    onOutcome(outcome);
  }
  return outcomes;
}
