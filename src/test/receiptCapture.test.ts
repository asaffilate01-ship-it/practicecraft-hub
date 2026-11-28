import { describe, expect, it, vi } from "vitest";
import { CapturePause, processCaptureBatch, validateCaptureBatch } from "@/lib/receiptCapture";
const image = { name: "receipt.jpg", size: 100, type: "image/jpeg" };
describe("Capture intake", () => {
  it("bounds the batch and validates every file before processing", () => {
    expect(() => validateCaptureBatch([image, image])).not.toThrow();
    expect(() => validateCaptureBatch([])).toThrow();
    expect(() => validateCaptureBatch(Array(6).fill(image))).toThrow();
    for (const file of [{ ...image, size: 0 }, { ...image, size: 10485761 }, { ...image, type: "application/pdf" }]) {
      expect(() => validateCaptureBatch([image, file])).toThrow();
    }
  });
  it("records individual results without retrying failed requests", async () => {
    const extract = vi.fn(async (n: number) => { if (n === 2) throw new Error("duplicate"); return n; });
    const results = await processCaptureBatch([1, 2, 3], extract, () => true, () => {});
    expect(results.map(r => r.status)).toEqual(["saved", "failed", "saved"]);
    expect(extract).toHaveBeenCalledTimes(3);
  });
  it("pauses on provider or authorization failures", async () => {
    const extract = vi.fn(async () => { throw new CapturePause("unavailable"); });
    const results = await processCaptureBatch([1, 2, 3], extract, () => true, () => {});
    expect(results.map(r => r.status)).toEqual(["failed", "skipped", "skipped"]);
    expect(extract).toHaveBeenCalledTimes(1);
  });
  it("does not start another extraction when the scope changes", async () => {
    let active = true;
    const extract = vi.fn(async () => { active = false; return 1; });
    const results = await processCaptureBatch([1, 2], extract, () => active, () => {});
    expect(results.map(r => r.status)).toEqual(["saved", "skipped"]);
    expect(extract).toHaveBeenCalledTimes(1);
  });
});
