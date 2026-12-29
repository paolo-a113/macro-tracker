export interface Env {
  DB: D1Database;
  /** Worker secret (`wrangler secret put LLM_API_KEY`). Without it, AI logging is off but everything else works. */
  LLM_API_KEY?: string;
  /** Any OpenAI-compatible chat completions endpoint with vision support. */
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  /** Max AI calls per UTC day across the whole app. The app has no sign-in, so this is the spending guard. */
  AI_DAILY_CAP?: string;
  /** Image model for food pictures, and how many may be drawn per UTC day. */
  SPRITE_MODEL?: string;
  SPRITE_DAILY_CAP?: string;
  OFF_BASE_URL?: string;
}
