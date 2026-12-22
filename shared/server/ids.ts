import { randomBytes } from "node:crypto";
export const newId = (prefix: string) => `${prefix}${BigInt(`0x${randomBytes(8).toString("hex")}`).toString(36)}`;
