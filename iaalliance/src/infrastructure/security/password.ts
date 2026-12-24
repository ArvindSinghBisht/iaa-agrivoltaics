import { randomBytes, scrypt as derive, timingSafeEqual } from "node:crypto";
const scrypt = (password: string, salt: string, length: number) =>
  new Promise<Buffer>((resolve, reject) =>
    derive(
      password,
      salt,
      length,
      { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return "scrypt-v1$" + salt + "$" + key.toString("hex");
}
export async function verifyPassword(password: string, encoded: string) {
  const [algorithm, salt, digest] = encoded.split("$");
  if (
    algorithm !== "scrypt-v1" ||
    !/^[a-f0-9]{32}$/.test(salt ?? "") ||
    !/^[a-f0-9]{128}$/.test(digest ?? "")
  )
    return false;
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return timingSafeEqual(key, Buffer.from(digest, "hex"));
}
let dummy: Promise<string> | undefined;
export async function consumePasswordWork(password: string) {
  dummy ??= hashPassword(
    "not-a-valid-account-" + randomBytes(24).toString("hex"),
  );
  await verifyPassword(password, await dummy);
}
