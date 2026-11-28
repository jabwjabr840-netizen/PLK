import { randomBytes } from "node:crypto";

/** 192 bits of cryptographic randomness; displayed as a grouped MFT license/access key. */
export function generateAccessKey(): string {
  const hex = randomBytes(24).toString("hex").toUpperCase();
  const groups = hex.match(/.{1,6}/g);
  if (!groups) throw new Error("Could not generate access key");
  return `MFT-${groups.join("-")}`;
}
