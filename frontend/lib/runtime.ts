/**
 * True in a production build, false under `next dev`.
 * Demo-only controls key off this so the shipped app contains none of them.
 */
export const isProduction = process.env.NODE_ENV === "production";
