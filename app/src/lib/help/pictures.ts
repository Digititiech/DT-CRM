/**
 * The pictures in help articles: public/help-img/<name>-<lang>.webp, and <name>-m-<lang>.webp for phones. All are of the sample
 * account (invented people). After a screen changes, take its picture again. Width and height in pixels, by language.
 */
export type Picture = { ar: [number, number]; en: [number, number]; arM: [number, number]; enM: [number, number] };
export const PICTURES: Record<string, Picture> = {
  board: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  campaign: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  customer: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  home: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  import: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  inbox: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  notifications: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  numbers: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  quote: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  reports: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  search: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  start: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  tasks: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  team: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
  templates: { ar: [1680, 1050], en: [1680, 1050], arM: [780, 1440], enM: [780, 1440] },
};
