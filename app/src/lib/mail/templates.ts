/** System emails in the recipient's language. Plain, RTL for Arabic, no remote images. */
type Lang = "ar" | "en";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function frame(lang: Lang, title: string, paras: string[], button?: { label: string; url: string }, foot?: string) {
  const dir = lang === "ar" ? "rtl" : "ltr";
  const align = lang === "ar" ? "right" : "left";
  const btn = button
    ? `<p style="margin:24px 0"><a href="${esc(button.url)}" style="background:#0f766e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;display:inline-block">${esc(button.label)}</a></p>
       <p style="font-size:12px;color:#6b7280;word-break:break-all" dir="ltr">${esc(button.url)}</p>`
    : "";
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#f6f7f9;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:28px;text-align:${align}" dir="${dir}">
<div style="display:inline-block;background:#0f766e;color:#fff;font-weight:bold;border-radius:8px;padding:6px 10px">DT</div>
<h1 style="font-size:20px;color:#111827">${esc(title)}</h1>
${paras.map((p) => `<p style="font-size:15px;line-height:1.7;color:#374151">${esc(p)}</p>`).join("\n")}
${btn}
${foot ? `<p style="font-size:12px;color:#9ca3af;margin-top:28px">${esc(foot)}</p>` : ""}
</div></body></html>`;
  const text = [title, "", ...paras, ...(button ? ["", `${button.label}: ${button.url}`] : []), ...(foot ? ["", foot] : [])].join("\n");
  return { subject: title, html, text };
}

const L = (lang: string | null | undefined): Lang => (lang === "en" ? "en" : "ar");

export function inviteEmail(v: { lang?: string | null; name: string; company: string; url: string; hours: number; email: string }) {
  const lang = L(v.lang);
  return lang === "ar"
    ? frame(
        "ar",
        `حسابك في DT-CRM جاهز — ${v.company}`,
        [`مرحباً ${v.name}،`, `أُنشئ لك حساب في ${v.company} على DT-CRM. اسم الدخول هو بريدك: ${v.email}`, `اضغط الزر لاختيار كلمة المرور. الرابط يعمل مرة واحدة خلال ${v.hours} ساعة.`],
        { label: "اختر كلمة المرور", url: v.url },
        "إذا لم تكن تتوقع هذه الرسالة فتجاهلها.",
      )
    : frame(
        "en",
        `Your DT-CRM account is ready — ${v.company}`,
        [`Hello ${v.name},`, `An account was created for you at ${v.company} on DT-CRM. You sign in with your email: ${v.email}`, `Use the button to choose your password. The link works once, within ${v.hours} hours.`],
        { label: "Choose password", url: v.url },
        "If you did not expect this email, ignore it.",
      );
}

/** A quote, invoice or reminder to a customer: the company's own words and a link. Nothing of the platform's in it. */
export function documentEmail(v: { company: string; title: string; text: string; url: string }) {
  const subject = `${v.title} | ${v.company}`;
  const html = `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#f6f7f9;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:28px;text-align:right" dir="rtl">
<p style="font-size:15px;font-weight:bold;color:#111827;margin:0 0 6px">${esc(v.company)}</p>
<h1 style="font-size:20px;color:#111827;margin:0 0 16px">${esc(v.title)}</h1>
${v.text ? `<p style="font-size:15px;line-height:1.8;color:#374151;white-space:pre-wrap">${esc(v.text)}</p>` : ""}
<p style="margin:24px 0"><a href="${esc(v.url)}" style="background:#0f766e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;display:inline-block">عرض المستند</a></p>
<p style="font-size:12px;color:#6b7280;word-break:break-all" dir="ltr">${esc(v.url)}</p>
</div></body></html>`;
  return { subject, html, text: [v.company, v.title, "", ...(v.text ? [v.text, ""] : []), v.url].join("\n") };
}

/** Someone with an account is added to another company: same email and password. */
export function addedToCompanyEmail(v: { lang?: string | null; name: string; company: string; url: string }) {
  return L(v.lang) === "ar"
    ? frame("ar", `أُضيف حسابك إلى ${v.company}`, [`مرحباً ${v.name}،`, `أصبح بإمكانك العمل في ${v.company} على DT-CRM بالبريد وكلمة المرور نفسيهما.`, "تنتقل بين شركاتك من اسم الشركة أعلى الصفحة."], { label: "تسجيل الدخول", url: v.url }, "إذا لم تكن تتوقع هذه الرسالة فتجاهلها.")
    : frame("en", `You were added to ${v.company}`, [`Hello ${v.name},`, `You can now work in ${v.company} on DT-CRM with the same email and password.`, "Move between your companies from the company name at the top of the page."], { label: "Sign in", url: v.url }, "If you did not expect this email, ignore it.");
}

export function resetEmail(v: { lang?: string | null; name: string; url: string; hours: number }) {
  const lang = L(v.lang);
  return lang === "ar"
    ? frame("ar", "إعادة تعيين كلمة المرور", [`مرحباً ${v.name}،`, `طُلبت إعادة تعيين كلمة مرورك. الرابط يعمل مرة واحدة خلال ${v.hours} ساعة.`], { label: "اختر كلمة مرور جديدة", url: v.url }, "إذا لم تطلب ذلك فتجاهل الرسالة؛ كلمة مرورك الحالية لم تتغير.")
    : frame("en", "Reset your password", [`Hello ${v.name},`, `A password reset was requested. The link works once, within ${v.hours} hours.`], { label: "Choose a new password", url: v.url }, "If you did not ask for this, ignore it; your password has not changed.");
}

export function passwordChangedEmail(v: { lang?: string | null; name: string; by: "self" | "admin"; url: string }) {
  const lang = L(v.lang);
  return lang === "ar"
    ? frame("ar", "تم تغيير كلمة المرور", [`مرحباً ${v.name}،`, v.by === "admin" ? "قام مدير الشركة بتغيير كلمة مرور حسابك، وأُغلقت جلساتك المفتوحة." : "تم تغيير كلمة مرور حسابك، وأُغلقت جلساتك المفتوحة على الأجهزة الأخرى.", "إذا لم تكن أنت أو مديرك، تواصل مع مدير الشركة فوراً."], { label: "تسجيل الدخول", url: v.url })
    : frame("en", "Your password was changed", [`Hello ${v.name},`, v.by === "admin" ? "Your company admin changed your password and your open sessions were signed out." : "Your password was changed and your other sessions were signed out.", "If this wasn't you or your admin, contact your company admin now."], { label: "Sign in", url: v.url });
}
