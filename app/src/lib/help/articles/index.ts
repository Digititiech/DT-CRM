import type { Article } from "../types";
import { START } from "./start";
import { MESSAGES } from "./messages";
import { CUSTOMERS } from "./customers";
import { WORK } from "./work";
import { FINANCE } from "./finance";
import { GROW } from "./grow";
import { ADMIN } from "./admin";
import { FIX } from "./fix";
import { PLATFORM } from "./platform";

/** Shown in this order. A new feature adds its article to the file of its category (see docs in ../types.ts). */
export const ARTICLES: Article[] = [...START, ...MESSAGES, ...CUSTOMERS, ...WORK, ...FINANCE, ...GROW, ...ADMIN, ...FIX, ...PLATFORM];
