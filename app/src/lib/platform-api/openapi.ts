import { PLATFORM_ENDPOINTS, type PParam } from "./reference";

/** A parameter's written type as JSON Schema; anything unusual becomes a described string. */
function schema(p: PParam): Record<string, unknown> {
  const nullable = / \| null$/.test(p.type);
  const t = p.type.replace(/ \| null$/, "");
  const s: Record<string, unknown> =
    t === "string[]" ? { type: "array", items: { type: "string" } }
    : t === "object[]" ? { type: "array", items: { type: "object" } }
    : t === "number" || t === "1–100" ? { type: "integer" }
    : t === "boolean" || t === "object" || t === "string" ? { type: t }
    : t === "YYYY-MM-DD" ? { type: "string", format: "date" }
    : t === '"delete"' ? { type: "string", enum: ["delete"] }
    : /^[\w]+( \| [\w]+)+$/.test(t) ? { type: "string", enum: t.split(" | ") }
    : { type: "string" };
  if (nullable) s.type = [s.type, "null"];
  return { ...s, description: p.en };
}

/** Built from the same list the server answers from, so it is never behind. */
export function openapi(base: string, name: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const g of PLATFORM_ENDPOINTS)
    for (const e of g.endpoints) {
      const fields = (e.body ?? []).filter((p) => p.name !== "…");
      (paths[e.path] ??= {})[e.method.toLowerCase()] = {
        operationId: `${e.method.toLowerCase()}${e.path.replace(/[{}.]/g, "").replace(/[/_-](\w)/g, (_, c: string) => c.toUpperCase())}`,
        tags: [g.en],
        summary: e.en,
        description: `${e.ar}${e.scope ? `\n\nPermission: ${e.scope}` : ""}`,
        parameters: [
          ...[...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } })),
          ...(e.query ?? []).map((p) => ({ name: p.name, in: "query", required: !!p.required, schema: schema(p) })),
        ],
        ...(e.body
          ? { requestBody: { required: e.body.some((p) => p.required), content: { "application/json": { schema: { type: "object", properties: Object.fromEntries(fields.map((p) => [p.name, schema(p)])), ...(fields.some((p) => p.required) ? { required: fields.filter((p) => p.required).map((p) => p.name) } : {}), ...(fields.length < e.body.length ? { additionalProperties: true } : {}) }, ...(e.example ? { example: JSON.parse(e.example) } : {}) } } } }
          : {}),
        responses: { [e.creates ? "201" : "200"]: { description: "OK" }, "4XX": { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } },
      };
    }
  return {
    openapi: "3.1.0",
    info: { title: `${name} platform API`, version: "1" },
    servers: [{ url: base }],
    security: [{ key: [] }],
    components: {
      securitySchemes: { key: { type: "http", scheme: "bearer" } },
      schemas: { Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } } },
    },
    paths,
  };
}
