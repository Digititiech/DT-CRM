/** The bar and its buttons, shared with the platform settings. It wraps onto new lines; it never slides sideways. */
export const tabBar = "flex flex-wrap gap-1 rounded-[14px] border border-line bg-surface p-1.5";
export const tabItem = (on: boolean) =>
  `flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-3 text-sm ${on ? "bg-brand font-semibold text-brand-ink" : "text-muted hover:bg-line-soft hover:text-foreground"}`;
