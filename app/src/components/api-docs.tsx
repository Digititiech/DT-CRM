import { useLocale, useTranslations } from "next-intl";

/** Pieces shared by the company API reference (/developers) and the platform one (/platform/api/docs). */
type T = { ar: string; en: string };
type Param = { name: string; type: string; required?: boolean } & T;
type Endpoint = { method: string; path: string; scope: string | null; query?: Param[]; body?: Param[]; example?: string; response?: string } & T;

export const code = "overflow-x-auto rounded-[10px] bg-[#0F1720] p-4 text-[12.5px] leading-6 text-[#E6EDF3]";
const METHOD: Record<string, string> = {
  GET: "bg-sky-100 text-sky-900",
  POST: "bg-emerald-100 text-emerald-900",
  PATCH: "bg-amber-100 text-amber-900",
  DELETE: "bg-red-100 text-red-900",
};
const anchor = (e: Endpoint) => `${e.method}-${e.path}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const useL = () => {
  const en = useLocale() === "en";
  return (x: T) => (en ? x.en : x.ar);
};

function Params({ title, list }: { title: string; list?: Param[] }) {
  const t = useTranslations("developers");
  const L = useL();
  if (!list?.length) return null;
  return (
    <div className="mt-3">
      <div className="mb-1 text-xs font-semibold text-gray-500">{title}</div>
      <dl className="text-[13px]">
        {list.map((p) => (
          <div key={p.name} className="gap-3 border-t border-gray-100 py-1.5 sm:grid sm:grid-cols-[13rem_1fr]">
            <dt>
              <code dir="ltr" className="font-semibold text-gray-900">{p.name}</code>
              {p.required && <span className="ms-1.5 text-[11px] text-red-700">{t("required")}</span>}
              <code dir="ltr" className="block break-words text-start text-[12px] text-gray-500">{p.type}</code>
            </dt>
            <dd className="text-gray-700">{L(p)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function EndpointCards({ endpoints, base, keyHint }: { endpoints: readonly Endpoint[]; base: string; keyHint: string }) {
  const t = useTranslations("developers");
  const L = useL();
  return (
    <div className="mt-4 space-y-5">
      {endpoints.map((e) => (
        <article key={anchor(e)} id={anchor(e)} className="scroll-mt-20 rounded-[12px] border border-gray-200 bg-white p-4 text-gray-900">
          <div className="flex flex-wrap items-center gap-2" dir="ltr">
            <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${METHOD[e.method]}`}>{e.method}</span>
            <code className="break-all text-[14px] font-semibold">{e.path}</code>
            <span className="flex-1" />
            <code className="rounded bg-gray-100 px-1.5 py-0.5 text-[11.5px] text-gray-600">{e.scope ?? t("anyKey")}</code>
          </div>
          <p className="mt-2 text-sm text-gray-700">{L(e)}</p>
          <Params title={t("query")} list={e.query} />
          <Params title={t("body")} list={e.body} />
          {e.example && (
            <pre dir="ltr" className={`${code} mt-3`}>{`curl -X ${e.method} ${base}${e.path.replace(/\{(\w+)\}/g, ":$1")} \\
  -H "Authorization: Bearer ${keyHint}" -H "Content-Type: application/json" \\
  -d '${e.example}'`}</pre>
          )}
          {e.response && (
            <>
              <h4 className="mt-3 text-xs font-semibold text-gray-500">{t("answer")}</h4>
              <pre dir="ltr" className={`${code} mt-1`}>{JSON.stringify(JSON.parse(e.response), null, 2)}</pre>
            </>
          )}
        </article>
      ))}
    </div>
  );
}

export function EndpointLinks({ endpoints }: { endpoints: readonly Endpoint[] }) {
  return (
    <ul className="mt-1 space-y-1 border-s border-gray-200 ps-3">
      {endpoints.map((e) => (
        <li key={anchor(e)}>
          <a href={`#${anchor(e)}`} className="flex gap-1.5 text-[12px] text-gray-500 hover:text-gray-900" dir="ltr">
            <span className="w-11 shrink-0 font-semibold">{e.method}</span>
            <span className="truncate">{e.path}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ScopeList({ groups }: { groups: readonly ({ key: string; scopes: readonly ({ scope: string } & T)[] } & T)[] }) {
  const L = useL();
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      {groups.map((g) => (
        <div key={g.key} className="rounded-[10px] border border-gray-200 bg-white p-4 text-gray-900">
          <h3 className="mb-2 font-semibold">{L(g)}</h3>
          <ul className="space-y-1.5 text-sm">
            {g.scopes.map((x) => (
              <li key={x.scope} className="flex flex-col">
                <code dir="ltr" className="text-start text-[12.5px] font-semibold text-teal-800">{x.scope}</code>
                <span className="text-gray-600">{L(x)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
