"use client";
import { useActionState, useState } from "react";
import { submitPublicForm, type SubmitResult } from "./actions";
import { PhoneInput } from "@/components/phone-input";

type Q = { key: string; label: string; type: string; required: boolean; options: { value: string; label: string }[] };

export function PublicForm({ company, form, lang, opened, dial, token, fields, text }: { dial: string; company: string; form: string; lang: "ar" | "en"; opened: "inside" | "embed" | "link"; token: string | null; fields: Q[]; text: Record<string, string> }) {
  const [state, action, pending] = useActionState<SubmitResult | null, FormData>(submitPublicForm.bind(null, company, form, lang, opened), null);
  const [rating, setRating] = useState<Record<string, number>>({});
  if (state?.ok) return <p role="status" className="mt-5 rounded-xl bg-green-50 p-4 text-green-800">{state.thanks}</p>;
  const errorText = (e: string) => (e === "required" ? text.required : e === "invalid phone" ? text.invalidPhone : e === "invalid email" ? text.invalidEmail : e === "file too large" ? text.tooLarge : text.failed);
  const field = "h-12 w-full rounded-xl border border-gray-300 px-3.5 text-[15px] outline-none focus:border-brand";
  return (
    <form action={action} className="mt-5 flex flex-col gap-4" encType="multipart/form-data">
      {token && <input type="hidden" name="c" value={token} />}
      <div aria-hidden className="absolute -start-[9999px]">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {state && !state.ok && !state.field && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{errorText(state.error)}</p>}
      {fields.map((q) => {
        const bad = state && !state.ok && state.field === q.key;
        const name = `q_${q.key}`;
        const id = `f-${q.key}`;
        return (
          <div key={q.key} className="flex flex-col gap-1.5">
            <label id={`${id}-l`} htmlFor={id} className="text-sm font-semibold">
              {q.label}
              {q.required && <span className="text-danger"> *</span>}
            </label>
            {q.type === "longtext" ? (
              <textarea id={id} name={name} required={q.required} rows={4} className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 outline-none focus:border-brand" />
            ) : q.type === "select" ? (
              <select id={id} name={name} required={q.required} defaultValue="" className={field}>
                <option value="" disabled>{text.choose}</option>
                {q.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : q.type === "multiselect" ? (
              <div id={id} role="group" aria-labelledby={`${id}-l`} className="flex flex-col gap-2">
                {q.options.map((o) => (
                  <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-gray-300 px-3.5 py-2 text-[15px] has-[:checked]:border-brand">
                    {/* A single box can be required by the browser; of several, the server checks that one is ticked. */}
                    <input type="checkbox" name={name} value={o.value} required={q.required && q.options.length === 1} className="h-5 w-5 accent-brand" />
                    {o.label}
                  </label>
                ))}
              </div>
            ) : q.type === "file" ? (
              <input id={id} name={name} type="file" required={q.required} multiple className="text-sm" />
            ) : q.type === "rating" ? (
              <div role="radiogroup" aria-labelledby={id} className="flex gap-2" dir="ltr">
                <span id={id} className="sr-only">{q.label}</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border text-lg ${rating[q.key] >= n ? "border-amber-400 bg-amber-50 text-amber-500" : "border-gray-300 text-gray-400"}`}>
                    <input type="radio" name={name} value={n} required={q.required} className="sr-only" onChange={() => setRating((r) => ({ ...r, [q.key]: n }))} />
                    ★<span className="sr-only">{n}</span>
                  </label>
                ))}
              </div>
            ) : q.type === "phone" ? (
              <PhoneInput defaultDial={dial} name={name} required={q.required} label={q.label} />
            ) : (
              <input
                id={id}
                name={name}
                required={q.required}
                type={q.type === "email" ? "email" : q.type === "number" ? "number" : q.type === "date" ? "date" : q.type === "phone" ? "tel" : "text"}
                inputMode={q.type === "phone" ? "tel" : undefined}
                dir={q.type === "phone" || q.type === "email" ? "ltr" : undefined}
                placeholder={q.type === "phone" ? "05X XXX XXXX" : undefined}
                className={field}
              />
            )}
            {bad && <span role="alert" className="text-sm text-danger">{errorText(state.error)}</span>}
          </div>
        );
      })}
      <button disabled={pending} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-brand-ink disabled:opacity-60">{text.submit}</button>
    </form>
  );
}
