import { describe, expect, it } from "vitest";
import { generateAccessKey } from "./keyGenerator";

describe("generateAccessKey", () => {
  it("returns a grouped MFT key with 192 bits of hex entropy", () => {
    const key = generateAccessKey();
    expect(key).toMatch(/^MFT-(?:[A-F0-9]{6}-){7}[A-F0-9]{6}$/);
  });

  it("generates distinct values for separate requests", () => {
    expect(generateAccessKey()).not.toBe(generateAccessKey());
  });
});
