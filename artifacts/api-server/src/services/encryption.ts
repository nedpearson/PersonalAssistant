import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const SALT_ROUNDS = 12;

export const encryptionService = {
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS);
  },

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  },

  hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  },

  generateSecureToken(bytes = 32): string {
    return crypto.randomBytes(bytes).toString("hex");
  },

  encrypt(text: string, key: string): string {
    const iv = crypto.randomBytes(16);
    const keyBuf = Buffer.from(key.padEnd(32).slice(0, 32), "utf8");
    const cipher = crypto.createCipheriv("aes-256-cbc", keyBuf, iv);
    const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return `${iv.toString("hex")}:${encrypted.toString("hex")}`;
  },

  decrypt(payload: string, key: string): string {
    const [ivHex, encHex] = payload.split(":");
    const iv = Buffer.from(ivHex, "hex");
    const keyBuf = Buffer.from(key.padEnd(32).slice(0, 32), "utf8");
    const decipher = crypto.createDecipheriv("aes-256-cbc", keyBuf, iv);
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  },
};
