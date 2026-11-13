import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELIZATION = 1;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password.normalize("NFKC"), salt, KEY_LENGTH, {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLELIZATION,
  });
  return `scrypt$${SCRYPT_COST}$${salt}$${derived.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, cost, salt, hash] = stored.split("$");
  if (
    scheme !== "scrypt" ||
    cost !== String(SCRYPT_COST) ||
    !salt ||
    !hash ||
    !/^[0-9a-f]{128}$/i.test(hash)
  ) {
    return false;
  }

  const expected = Buffer.from(hash, "hex");
  const derived = scryptSync(password.normalize("NFKC"), salt, expected.length, {
    N: Number(cost),
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLELIZATION,
  });

  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
