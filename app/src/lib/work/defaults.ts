/**
 * Default work-item types, seeded once. Stage and field names follow the
 * client's GoHighLevel setup (spec §5.1) so the team sees familiar names.
 * Admins can change all of this later.
 */

export type FieldDef = {
  key: string;
  labelAr: string;
  labelEn: string;
  type: "text" | "longtext" | "number" | "money" | "date" | "select" | "multiselect" | "file" | "phone" | "email";
  options?: { value: string; labelAr: string; labelEn: string }[];
  required?: boolean;
  /** Customer fields: shown at the top of the profile; the rest sit under «More». */
  pinned?: boolean;
};

export type StageDef = { key: string; nameAr: string; nameEn: string };

export type TypeDef = {
  key: string;
  nameAr: string;
  nameEn: string;
  stages: StageDef[];
  fields: FieldDef[];
  rules: { statuses: ("open" | "won" | "lost" | "abandoned")[]; abandonedReasons?: string[]; lostReasons?: string[]; lostNeedsReason?: boolean; titleTemplate?: string };
  position: number;
};

const opt = (value: string, labelAr: string, labelEn = value) => ({ value, labelAr, labelEn });

export const professions = [
  opt("driver", "سائق", "Driver"),
  opt("maid", "خادمة", "Maid"),
  opt("babysitter", "مربية أطفال", "Babysitter"),
  opt("elderly_care", "رعاية كبار السن", "Elderly care"),
  opt("cook", "طباخة", "Cook"),
  opt("nurse", "ممرضة", "Nurse"),
  opt("private_teacher", "مدرس خاص", "Private teacher"),
];

export const transactions = [
  opt("e_visa", "تأشيرة إلكترونية", "E-Visa"),
  opt("change_status", "تعديل وضع", "Change Status"),
  opt("medical", "فحص طبي", "Medical"),
  opt("medical_photo", "فحص طبي وصورة", "Medical & Photo"),
  opt("eid", "طلب هوية", "EID Application"),
  opt("insurance_daman", "تأمين ضمان", "Insurance Daman"),
  opt("insurance_dhafra", "تأمين الظفرة", "Insurance Dhafra"),
  opt("residency", "إقامة", "Residency"),
  opt("biometric", "بصمة", "Biometric"),
  opt("other_online", "خدمة أونلاين أخرى", "Other Online Service"),
];

export const complaintTypes = [
  "عدم تواصل المبيعات",
  "أسلوب موظف",
  "تأخير الإجراءات",
  "عدم إرسال الطلبات",
  "رفض العمل",
  "تأخر وصول العاملة",
  "إسترجاع نقدي",
  "نواقص ملفات التدريب (شهادة التدريب)",
  "راتب العاملة بعد التجربية",
  "هروب العاملة",
  "معاملات الوزارة",
  "معاملات أونلاين",
  "معاملات خلصها",
  "شكاوي عامة",
  "طلب تواصل",
  "طلب عام",
].map((t) => opt(t, t, t));

export const abandonedReasons = [
  "انتظار اختيار العمالة",
  "انتظار توفير المهنة المطلوبة",
  "انتظار التواصل من قبل العميل",
  "العميل لايرغب بالتحدث بسبب التأخير في الرد",
];

const notes: FieldDef = { key: "notes", labelAr: "ملاحظات", labelEn: "Notes", type: "longtext" };
const reference: FieldDef = { key: "reference_number", labelAr: "الرقم المرجعي", labelEn: "Reference number", type: "text" };

/** The GoHighLevel client's workflows (recruitment office): used by the GoHighLevel importer only. */
export const ghlTypes: TypeDef[] = [
  {
    key: "sales_request",
    nameAr: "طلب مبيعات",
    nameEn: "Sales request",
    position: 1,
    stages: [
      { key: "new_orders", nameAr: "طلبات جديدة", nameEn: "New Orders" },
      { key: "my_orders", nameAr: "طلباتي", nameEn: "My Orders" },
      { key: "pending_orders", nameAr: "طلبات معلّقة", nameEn: "Pending Orders" },
    ],
    fields: [
      { key: "profession", labelAr: "المهنة", labelEn: "Profession", type: "select", options: professions },
      { key: "worker_name", labelAr: "اسم العاملة", labelEn: "Worker name", type: "text" },
      {
        key: "country_status",
        labelAr: "مكان العاملة",
        labelEn: "Country status",
        type: "select",
        options: [opt("inside", "داخل الدولة", "Inside Country"), opt("outside", "خارج الدولة", "Outside Country")],
      },
      {
        key: "interest_level",
        labelAr: "مستوى الاهتمام",
        labelEn: "Interest level",
        type: "select",
        options: [opt("high", "عالي", "High"), opt("medium", "متوسط", "Medium"), opt("low", "منخفض", "Low")],
      },
      { key: "transactions", labelAr: "المعاملات المطلوبة", labelEn: "Transactions required", type: "multiselect", options: transactions },
      {
        key: "contacting_type",
        labelAr: "نوع التواصل",
        labelEn: "Contacting type",
        type: "select",
        options: [opt("inbound", "وارد", "Inbound"), opt("outbound", "صادر", "Outbound")],
      },
      {
        key: "lead_source",
        labelAr: "مصدر الطلب",
        labelEn: "Lead source",
        type: "select",
        options: [opt("call", "اتصال", "Call"), opt("whatsapp", "واتساب", "WhatsApp"), opt("walk_in", "حضور", "Walk-In")],
      },
      reference,
      { key: "sponsor_documents", labelAr: "مستندات الكفيل", labelEn: "Sponsor documents", type: "file" },
      { key: "worker_documents", labelAr: "مستندات العاملة", labelEn: "Worker documents", type: "file" },
      notes,
    ],
    rules: { statuses: ["open", "won", "lost", "abandoned"], abandonedReasons, lostNeedsReason: true },
  },
  {
    key: "vip_request",
    nameAr: "طلب VIP",
    nameEn: "VIP request",
    position: 2,
    stages: [
      { key: "new_vip", nameAr: "VIP جديد", nameEn: "New VIP" },
      { key: "fund_transferred", nameAr: "تم التحويل", nameEn: "Fund Transferred" },
      { key: "processing", nameAr: "قيد التنفيذ", nameEn: "Processing" },
      { key: "completed", nameAr: "مكتمل", nameEn: "Completed" },
    ],
    fields: [
      { key: "profession", labelAr: "المهنة", labelEn: "Profession", type: "select", options: professions },
      { key: "amount_transferred", labelAr: "المبلغ المحوّل", labelEn: "Amount transferred", type: "money" },
      { key: "transfer_slip", labelAr: "إيصال التحويل", labelEn: "Transfer slip", type: "file" },
      reference,
      notes,
    ],
    rules: { statuses: ["open", "won", "lost"], lostNeedsReason: true },
  },
  {
    key: "general_inquiry",
    nameAr: "استفسار عام",
    nameEn: "General inquiry",
    position: 3,
    stages: [
      { key: "open", nameAr: "جديد", nameEn: "Open" },
      { key: "answered", nameAr: "تم الرد", nameEn: "Answered" },
      { key: "closed", nameAr: "مغلق", nameEn: "Closed" },
    ],
    fields: [notes],
    rules: { statuses: ["open"] },
  },
  {
    key: "refund",
    nameAr: "استرجاع مبلغ",
    nameEn: "Refund",
    position: 4,
    stages: [
      { key: "pending", nameAr: "ريفندات معلقة", nameEn: "Pending" },
      { key: "paid", nameAr: "تم الدفع", nameEn: "Paid" },
    ],
    fields: [
      { key: "amount_transferred", labelAr: "المبلغ المحوّل", labelEn: "Amount transferred", type: "money" },
      { key: "amount_refunded", labelAr: "المبلغ المسترجع", labelEn: "Amount refunded", type: "money" },
      { key: "refund_reason", labelAr: "سبب الاسترجاع", labelEn: "Refund reason", type: "longtext", required: true },
      { key: "transfer_slip", labelAr: "إيصال التحويل", labelEn: "Transfer slip", type: "file" },
      { key: "refund_paper", labelAr: "ورقة الاسترجاع", labelEn: "Refund paper", type: "file" },
      reference,
    ],
    rules: { statuses: ["open"] },
  },
  {
    key: "complaint",
    nameAr: "شكوى",
    nameEn: "Complaint",
    position: 5,
    stages: [
      { key: "new", nameAr: "شكوى جديدة", nameEn: "New Complaints" },
      { key: "with_manager", nameAr: "عند المدير", nameEn: "With Manager" },
      { key: "pending", nameAr: "معلّقة", nameEn: "Pending" },
      { key: "solved", nameAr: "تم الحل", nameEn: "Solved" },
      { key: "unsolved", nameAr: "لم تُحل", nameEn: "Un-Solved" },
      { key: "closed", nameAr: "مغلقة", nameEn: "Closed" },
    ],
    fields: [
      { key: "complaint_type", labelAr: "نوع الشكوى", labelEn: "Complaint type", type: "select", options: complaintTypes, required: true },
      {
        key: "category",
        labelAr: "الجهة",
        labelEn: "Category",
        type: "select",
        required: true,
        options: [opt("sales", "مبيعات", "Sales"), opt("admin", "إدارة", "Admin"), opt("general", "عامة", "General")],
      },
      { key: "complaint_notes", labelAr: "تفاصيل الشكوى", labelEn: "Complaint notes", type: "longtext" },
      notes,
    ],
    rules: { statuses: ["open"] },
  },
  {
    // Customer ratings of the employee who served them (GoHighLevel's rating pipeline).
    key: "rating",
    nameAr: "تقييمات العملاء",
    nameEn: "Customer ratings",
    position: 6,
    stages: [
      { key: "new", nameAr: "تقييم جديد", nameEn: "New rating" },
      { key: "good", nameAr: "تقييم جيد", nameEn: "Good rating" },
      { key: "bad", nameAr: "تقييم منخفض", nameEn: "Low rating" },
      { key: "followed_up", nameAr: "تمت المتابعة", nameEn: "Followed up" },
    ],
    fields: [
      { key: "score", labelAr: "التقييم (من 5)", labelEn: "Score (of 5)", type: "number" },
      { key: "comment", labelAr: "ملاحظات العميل", labelEn: "Customer comments", type: "longtext" },
      notes,
    ],
    rules: { statuses: ["open", "won"], titleTemplate: "{name} | {field.score}/5 | {date}" },
  },
];

/** The GoHighLevel client's customer fields: used by the GoHighLevel importer only. */
export const ghlContactFields: FieldDef[] = [
  { key: "profession", labelAr: "المهنة", labelEn: "Profession", type: "select", options: professions },
  { key: "worker_name", labelAr: "اسم العاملة", labelEn: "Worker name", type: "text" },
  {
    key: "interest_level",
    labelAr: "مستوى الاهتمام",
    labelEn: "Interest level",
    type: "select",
    options: [opt("high", "عالي", "High"), opt("medium", "متوسط", "Medium"), opt("low", "منخفض", "Low")],
  },
  { key: "contract_expiration", labelAr: "انتهاء العقد", labelEn: "Contract expiration", type: "date" },
  { key: "reference_number", labelAr: "الرقم المرجعي", labelEn: "Reference number", type: "text" },
  { key: "second_phone", labelAr: "هاتف آخر", labelEn: "Other phone", type: "phone" },
  { key: "customer_documents", labelAr: "مستندات العميل", labelEn: "Customer documents", type: "file" },
  { key: "remarks", labelAr: "ملاحظات", labelEn: "Remarks", type: "longtext" },
];

/*
 * What a NEW company gets (owner, 2026-12-27): only workflows and customer fields that suit any
 * business. Nothing of one client's trade (no sales-request or VIP workflow, no profession or
 * worker fields); each company adds its own in Settings.
 */
const genericComplaintTypes = [
  opt("service", "جودة الخدمة", "Service quality"),
  opt("product", "جودة المنتج", "Product quality"),
  opt("staff", "تعامل موظف", "Staff behaviour"),
  opt("delay", "تأخير", "Delay"),
  opt("billing", "فاتورة أو دفع", "Billing or payment"),
  opt("refund", "استرجاع مبلغ", "Refund"),
  opt("other", "أخرى", "Other"),
];

export const defaultTypes: TypeDef[] = ([
  ghlTypes.find((t) => t.key === "general_inquiry")!,
  {
    ...ghlTypes.find((t) => t.key === "complaint")!,
    position: 2,
    fields: [
      { key: "complaint_type", labelAr: "نوع الشكوى", labelEn: "Complaint type", type: "select", options: genericComplaintTypes, required: true },
      {
        key: "category",
        labelAr: "الجهة",
        labelEn: "Category",
        type: "select",
        required: true,
        options: [opt("sales", "مبيعات", "Sales"), opt("admin", "إدارة", "Admin"), opt("general", "عامة", "General")],
      },
      { key: "complaint_notes", labelAr: "تفاصيل الشكوى", labelEn: "Complaint notes", type: "longtext" },
    ],
  },
  {
    key: "refund",
    nameAr: "استرجاع مبلغ",
    nameEn: "Refund",
    position: 3,
    stages: [
      { key: "pending", nameAr: "قيد المراجعة", nameEn: "Pending" },
      { key: "paid", nameAr: "تم الدفع", nameEn: "Paid" },
    ],
    fields: [
      { key: "amount_refunded", labelAr: "المبلغ المسترجع", labelEn: "Amount refunded", type: "money" },
      { key: "refund_reason", labelAr: "سبب الاسترجاع", labelEn: "Refund reason", type: "longtext", required: true },
      { key: "refund_document", labelAr: "مستند الاسترجاع", labelEn: "Refund document", type: "file" },
    ],
    rules: ghlTypes.find((t) => t.key === "refund")!.rules,
  },
  { ...ghlTypes.find((t) => t.key === "rating")!, position: 4 },
] as TypeDef[]).map((t, i) => ({ ...t, position: i + 1 }));

/** Customer fields every business uses: company, job, address, source, and the like. */
export const defaultContactFields: FieldDef[] = [
  { key: "company_name", labelAr: "الشركة", labelEn: "Company", type: "text" },
  { key: "job_title", labelAr: "المسمى الوظيفي", labelEn: "Job title", type: "text" },
  { key: "second_phone", labelAr: "هاتف آخر", labelEn: "Other phone", type: "phone" },
  { key: "website", labelAr: "الموقع الإلكتروني", labelEn: "Website", type: "text" },
  { key: "country", labelAr: "الدولة", labelEn: "Country", type: "text" },
  { key: "city", labelAr: "المدينة", labelEn: "City", type: "text" },
  { key: "address", labelAr: "العنوان", labelEn: "Address", type: "longtext" },
  {
    key: "lead_source",
    labelAr: "مصدر العميل",
    labelEn: "Lead source",
    type: "select",
    options: [opt("website", "الموقع الإلكتروني", "Website"), opt("whatsapp", "واتساب", "WhatsApp"), opt("social", "وسائل التواصل", "Social media"), opt("ads", "إعلان", "Ad"), opt("referral", "توصية", "Referral"), opt("walk_in", "زيارة", "Walk-in"), opt("other", "أخرى", "Other")],
  },
  { key: "birth_date", labelAr: "تاريخ الميلاد", labelEn: "Birth date", type: "date" },
  { key: "reference_number", labelAr: "الرقم المرجعي", labelEn: "Reference number", type: "text" },
  { key: "customer_documents", labelAr: "مستندات العميل", labelEn: "Customer documents", type: "file" },
  { key: "remarks", labelAr: "ملاحظات", labelEn: "Remarks", type: "longtext" },
];

export const CONTACT_FIELDS_KEY = "contact_fields";
export { COMPLAINT_WATCHERS_KEY } from "@/lib/settings/keys";
