import { describe, expect, it, vi } from "vitest";
import { claimChunkRecovery, isChunkLoadError } from "@/lib/chunkRecovery";

describe("route download recovery", () => {
  it("recognises the reported login module failure and browser variants", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: /assets/Login-DddkM-0B.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed"))).toBe(true);
    expect(isChunkLoadError(new Error("Invalid password"))).toBe(false);
  });
  it("persists the retry guard and stops reload loops", () => {
    const storage = { getItem: vi.fn(() => ""), setItem: vi.fn() };
    expect(claimChunkRecovery(storage, 100_000)).toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith("taxlounge-chunk-recovery", "100000");
    expect(claimChunkRecovery(storage, 100_001)).toBe(false);
    expect(claimChunkRecovery(storage, 160_000)).toBe(true);
  });
  it("honours a previous attempt after a page reload", () => {
    expect(claimChunkRecovery({ getItem: () => "200000", setItem: vi.fn() }, 200_001)).toBe(false);
  });
  it("still guards retries when browser storage is denied", () => {
    const storage = { getItem: () => { throw Error("denied"); }, setItem: () => { throw Error("denied"); } };
    expect(claimChunkRecovery(storage, 300_000)).toBe(true);
    expect(claimChunkRecovery(storage, 300_001)).toBe(false);
  });
});