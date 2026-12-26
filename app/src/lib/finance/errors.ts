/** Arabic wording for the bookkeeping errors (the service speaks English, like the rest of the code). */
const AR: [RegExp, string][] = [
  [/add at least one line/, "أضف بنداً واحداً على الأقل."],
  [/every line needs a description/, "كل بند يحتاج وصفاً."],
  [/quantity must be more than zero/, "الكمية يجب أن تكون أكبر من صفر."],
  [/price cannot be negative/, "السعر لا يمكن أن يكون سالباً."],
  [/discount must be/, "الخصم بين 0 و100%."],
  [/tax rate must be/, "نسبة الضريبة بين 0 و100%."],
  [/not a number/, "رقم غير صحيح."],
  [/customer not found/, "العميل غير موجود."],
  [/only drafts can be edited/, "لا يُعدَّل إلا المسودة. الفاتورة الصادرة تُلغى بإشعار دائن."],
  [/already issued/, "صدر هذا المستند من قبل."],
  [/issued documents are never deleted/, "المستند الصادر لا يُحذف. ألغِ الفاتورة بإشعار دائن."],
  [/issue the quote first/, "أصدر عرض السعر أولاً."],
  [/rejected this quote/, "رفض العميل هذا العرض."],
  [/quote of this customer was deleted|customer of this quote was deleted|customer was deleted/, "حُذف عميل هذا المستند."],
  [/only a sent quote/, "لا يُقبل أو يُرفض إلا عرض مرسل."],
  [/marked delivered/, "يُسجَّل التسليم على فاتورة صادرة فقط."],
  [/unknown payment method/, "طريقة دفع غير معروفة."],
  [/payments are recorded on invoices/, "الدفعات تُسجَّل على الفواتير."],
  [/issue the invoice first|issue it first/, "أصدر المستند أولاً."],
  [/this invoice was cancelled|already cancelled/, "هذه الفاتورة ملغاة."],
  [/must be more than zero/, "المبلغ يجب أن يكون أكبر من صفر."],
  [/more than what is left to pay \(([\d.]+)\)/, "المبلغ أكبر من المتبقي ($1)."],
  [/choose a cash or bank account|cash or bank account it was paid from/, "اختر حساب النقد أو البنك."],
  [/give a reason/, "اكتب السبب."],
  [/already voided/, "أُلغي من قبل."],
  [/not an invoice|not a quote/, "نوع المستند غير مناسب لهذه العملية."],
  [/a draft is deleted/, "المسودة تُحذف ولا تحتاج إشعاراً دائناً."],
  [/void the payments on this invoice first/, "ألغِ دفعات هذه الفاتورة أولاً."],
  [/choose an expense category/, "اختر نوع المصروف."],
  [/VAT cannot be negative/, "الضريبة لا يمكن أن تكون سالبة."],
  [/needs its tax number/, "الشركة المسجلة في الضريبة تحتاج رقمها الضريبي (الإمارات 15 رقماً، عُمان OM ثم 10 أرقام)."],
  [/asked not to be contacted/, "طلب العميل عدم التواصل معه."],
  [/no WhatsApp number/, "لا يوجد رقم واتساب مربوط للإرسال منه."],
  [/larger than 10 MB/, "الملف أكبر من 10 ميغابايت."],
  [/only PDF, PNG, JPG or WEBP/, "الملف يجب أن يكون PDF أو صورة PNG/JPG/WEBP."],
  [/name required/, "اكتب الاسم."],
  [/forbidden/, "ليست لديك صلاحية لهذه العملية."],
  [/not found/, "غير موجود."],
];
export function finErr(msg: string, locale: string) {
  if (locale !== "ar") return msg;
  for (const [re, ar] of AR) {
    const m = msg.match(re);
    if (m) return ar.replace("$1", m[1] ?? "");
  }
  return "تعذّر إكمال العملية: " + msg;
}
