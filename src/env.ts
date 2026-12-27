export interface Env {
  DB: D1Database;
  /** Signs the sign-in cookie. Made by `npm run setup`. */
  SESSION_SECRET: string;
  DASH_PASSWORD: string;
  /** The sync scripts send this. Made by `npm run setup`. */
  INGEST_TOKEN: string;
  /** Optional second factor. */
  TOTP_SECRET?: string;
  /** Optional: turns on the Ask page. */
  ANTHROPIC_API_KEY?: string;
  CLAUDE_MODEL?: string;
  /** "1" = no sign-in, nothing can be changed. Only for the made-up demo data. */
  DEMO?: string;
  ASSETS?: { fetch(req: Request): Promise<Response> };
}
