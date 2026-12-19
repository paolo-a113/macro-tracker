export interface Env {
  DB: D1Database;
  /** Worker secret (`wrangler secret put PASSCODE`). If unset, nobody can sign in. */
  PASSCODE?: string;
  /** Local development only; ignored unless the request comes from localhost. */
  DEV_AUTH_BYPASS?: string;
}
