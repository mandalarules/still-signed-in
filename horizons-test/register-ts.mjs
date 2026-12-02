// Tiny loader hook: lets Node run the copied TypeScript with ".js" import specifiers. No install needed.
import { register } from "node:module";
register("./ts-hooks.mjs", import.meta.url);
