/** The bar and its buttons, shared with the platform settings. Phones slide it sideways; wider screens wrap it. */
export const tabBar = "flex gap-1 overflow-x-auto rounded-[14px] border border-line bg-surface p-1.5 md:flex-wrap";
export const tabItem = (on: boolean) =>
  `flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-3 text-sm ${on ? "bg-brand font-semibold text-brand-ink" : "text-muted hover:bg-line-soft hover:text-foreground"}`;
