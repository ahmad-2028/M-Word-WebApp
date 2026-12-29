import mysql, { type Pool } from "mysql2/promise";

if (typeof window !== "undefined") {
  throw new Error("src/lib/server/db.ts cannot be imported in client code.");
}

declare global {
  var __mwordMysqlPool: Pool | undefined;
}

export function getDbPool(): Pool {
  if (!globalThis.__mwordMysqlPool) {
    globalThis.__mwordMysqlPool = mysql.createPool({
      host: process.env.DB_HOST || "127.0.0.1",
      port: Number(process.env.DB_PORT || "3306"),
      user: process.env.DB_USER || "root",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "word",
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: "utf8mb4",
      timezone: "Z",
    });
  }
  return globalThis.__mwordMysqlPool;
}

export function isDuplicateEntryError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string; errno?: number }).code;
  const errno = (err as { code?: string; errno?: number }).errno;
  return code === "ER_DUP_ENTRY" || errno === 1062;
}
