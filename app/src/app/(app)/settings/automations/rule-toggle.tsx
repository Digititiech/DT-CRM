"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toggleRuleAction, setRoutingAction } from "./actions";

/** On/off switch for a rule, or (routing) for one of the built-in routing switches. */
export function RuleToggle({ id, active, disabled, routing, label }: { id: string; active: boolean; disabled: boolean; routing?: "byNumber" | "follow"; label?: string }) {
  const t = useTranslations("automation");
  const [on, setOn] = useState(active);
  const [pending, start] = useTransition();
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label ? `${label}: ${on ? t("on") : t("off")}` : on ? t("on") : t("off")}
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          setOn(!on);
          const r = routing ? await setRoutingAction(routing, !on) : await toggleRuleAction(id, !on);
          if (!r.ok) setOn(on);
        })
      }
      className={`relative h-[26px] w-11 shrink-0 rounded-full transition ${on ? "bg-brand" : "bg-gray-300"} disabled:opacity-60`}
    >
      <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white transition-all ${on ? "end-[3px]" : "start-[3px]"}`} />
    </button>
  );
}
