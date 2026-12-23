"use server";
import { cookies } from "next/headers";

export async function setLocale(form: FormData) {
  const locale = form.get("locale") === "en" ? "en" : "ar";
  (await cookies()).set("locale", locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
