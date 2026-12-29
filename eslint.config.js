import { rules } from "./kit/config/eslint.js";

export default rules(
  ["engine/**/*.ts", "app/**/*.ts", "tests/**/*.ts", "vite.config.ts", "playwright.config.ts"],
  import.meta.dirname,
);
