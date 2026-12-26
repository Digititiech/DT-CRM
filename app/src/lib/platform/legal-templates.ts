/**
 * Starter privacy policy and terms of use, written for a UAE operator under the
 * PDPL (Federal Decree-Law No. 45 of 2021). A starting point to adapt: the
 * platform admin is told to have them reviewed by a lawyer before publishing.
 */
type V = { name: string; owner: string; email: string; country: string };

export function privacyTemplate(lang: "ar" | "en", v: V) {
  const owner = v.owner || (lang === "ar" ? "[اسم الجهة المشغّلة]" : "[Operator name]");
  const email = v.email || (lang === "ar" ? "[بريد التواصل]" : "[contact email]");
  if (lang === "en")
    return `This policy explains how ${owner} ("we") collects, uses and protects personal data in ${v.name}, a customer-management platform that companies use to talk to their customers over WhatsApp.

# Who is responsible
Each company that uses ${v.name} controls the data of its own customers. We process that data on the company's behalf, only to run the service. For account data of company staff, we are the controller.

# What we collect
- Account data: name, email, phone and role of company staff, and sign-in records.
- Customer data entered or received by a company: names, phone numbers, messages, files, forms and notes.
- Technical data: device and browser type, IP address, and security logs.

# Why we use it
- To provide and secure the service, including sending and receiving messages.
- To support companies and fix problems.
- To meet legal obligations.
We do not sell personal data and do not use customer data for our own marketing.

# Sharing
We share data only with providers who help us run the service (hosting, email), under contracts that protect it, or when the law requires it.

# Storage and security
Data is encrypted in transit, access is limited by role, and daily backups are kept. Data is kept while the company's account is active, and deleted after the account is closed and the retention period ends.

# Your rights
Under the UAE Personal Data Protection Law you may ask to access, correct or delete your data, or object to its processing. Customers of a company should contact that company first; you can also write to us at ${email}.

# Changes
We may update this policy; the date at the top shows the latest version.

# Contact
${owner} — ${email}${v.country ? ` — ${v.country}` : ""}`;
  return `توضّح هذه السياسة كيف تجمع ${owner} («نحن») البيانات الشخصية وتستخدمها وتحميها في منصة ${v.name}، وهي منصة لإدارة العملاء تستخدمها الشركات للتواصل مع عملائها عبر واتساب.

# من المسؤول عن البيانات
كل شركة تستخدم ${v.name} هي المسؤولة عن بيانات عملائها. نحن نعالج هذه البيانات نيابةً عنها ولغرض تشغيل الخدمة فقط. أما بيانات حسابات موظفي الشركات فنحن المسؤولون عنها.

# البيانات التي نجمعها
- بيانات الحساب: اسم الموظف وبريده وهاتفه ودوره، وسجلات الدخول.
- بيانات العملاء التي تُدخلها الشركة أو تستقبلها: الأسماء وأرقام الهاتف والرسائل والملفات والنماذج والملاحظات.
- بيانات تقنية: نوع الجهاز والمتصفح وعنوان IP وسجلات الأمان.

# لماذا نستخدمها
- لتقديم الخدمة وحمايتها، بما في ذلك إرسال الرسائل واستقبالها.
- لدعم الشركات وحل المشكلات.
- للوفاء بالالتزامات القانونية.
لا نبيع البيانات الشخصية، ولا نستخدم بيانات العملاء في تسويقنا.

# مشاركة البيانات
نشارك البيانات فقط مع مزوّدين يساعدوننا في تشغيل الخدمة (الاستضافة والبريد) بموجب عقود تحميها، أو عندما يُلزمنا القانون بذلك.

# الحفظ والأمان
تُشفَّر البيانات أثناء النقل، ويُقيَّد الوصول إليها حسب الصلاحيات، وتُحفظ نسخ احتياطية يومية. تبقى البيانات ما دام حساب الشركة قائماً، وتُحذف بعد إغلاقه وانتهاء مدة الاحتفاظ.

# حقوقك
وفق قانون حماية البيانات الشخصية في دولة الإمارات، يحق لك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها أو الاعتراض على معالجتها. يتواصل عملاء الشركة معها أولاً، ويمكنك أيضاً مراسلتنا على ${email}.

# التعديلات
قد نحدّث هذه السياسة، ويوضّح التاريخ أعلى الصفحة آخر نسخة.

# التواصل
${owner} — ${email}${v.country ? ` — ${v.country}` : ""}`;
}

export function termsTemplate(lang: "ar" | "en", v: V) {
  const owner = v.owner || (lang === "ar" ? "[اسم الجهة المشغّلة]" : "[Operator name]");
  const email = v.email || (lang === "ar" ? "[بريد التواصل]" : "[contact email]");
  if (lang === "en")
    return `These terms govern the use of ${v.name}, provided by ${owner}. By using the service, the company and its staff accept them.

# The service
${v.name} lets a company manage customers, conversations, workflows, forms and campaigns, connected to its own WhatsApp numbers.

# Accounts
- The company admin is responsible for staff accounts, their permissions, and keeping passwords private.
- Tell us at once about any unauthorised use.

# Acceptable use
- Use the service lawfully and only message people who agreed to be contacted.
- Respect opt-out requests; the platform honours them in every campaign.
- No spam, fraud, harassment, or content that breaks the law.

# WhatsApp
Numbers are linked by QR code, which is not an official WhatsApp business channel. WhatsApp may restrict or ban a number, especially for bulk messages. The company accepts this risk; we are not liable for a ban or for changes made by WhatsApp.

# Plans, payment and suspension
- The service is provided under the plan agreed with the company. Partner plans may have no fixed term.
- If payment is late, the service may be suspended after the grace period. We may also pause or stop a company's service for a breach of these terms.
- A stopped company's data is kept for the retention period, then deleted.

# Data
The company owns its data and can export it. We handle personal data as described in our privacy policy.

# Availability and liability
We work to keep the service available and backed up, but it is provided "as is". To the extent the law allows, our liability is limited to the fees paid for the last three months.

# Changes and law
We may update these terms; continued use means acceptance. These terms are governed by the laws of the United Arab Emirates.

# Contact
${owner} — ${email}`;
  return `تنظّم هذه الشروط استخدام منصة ${v.name} التي تقدّمها ${owner}. باستخدام الخدمة توافق الشركة وموظفوها عليها.

# الخدمة
تتيح ${v.name} للشركة إدارة العملاء والمحادثات وسير العمل والنماذج والحملات، مربوطةً بأرقام واتساب الخاصة بها.

# الحسابات
- مدير الشركة مسؤول عن حسابات الموظفين وصلاحياتهم والحفاظ على سرية كلمات المرور.
- أبلغنا فوراً عن أي استخدام غير مصرّح به.

# الاستخدام المقبول
- استخدم الخدمة وفق القانون، وراسل فقط من وافق على التواصل معه.
- احترم طلبات إلغاء الاشتراك، والمنصة تطبّقها في كل حملة.
- يُمنع الإزعاج والاحتيال والمضايقة وأي محتوى مخالف للقانون.

# واتساب
تُربط الأرقام برمز QR، وهي ليست قناة أعمال رسمية من واتساب. قد يقيّد واتساب الرقم أو يحظره، خصوصاً مع الرسائل الجماعية. تتحمّل الشركة هذا الخطر، ولسنا مسؤولين عن الحظر أو عن تغييرات واتساب.

# الباقات والدفع والإيقاف
- تُقدَّم الخدمة وفق الباقة المتفق عليها مع الشركة، وقد لا يكون لباقات الشركاء مدة محددة.
- عند تأخر الدفع قد تُوقف الخدمة بعد انتهاء المهلة، ويحق لنا إيقاف الخدمة مؤقتاً أو نهائياً عند مخالفة هذه الشروط.
- تُحفظ بيانات الشركة الموقوفة طوال مدة الاحتفاظ ثم تُحذف.

# البيانات
البيانات ملك للشركة ويمكنها تصديرها، ونتعامل مع البيانات الشخصية كما توضّح سياسة الخصوصية.

# التوفر والمسؤولية
نعمل على إبقاء الخدمة متاحة ومحفوظة احتياطياً، لكنها تُقدَّم «كما هي». وفي حدود ما يسمح به القانون، تقتصر مسؤوليتنا على الرسوم المدفوعة عن آخر ثلاثة أشهر.

# التعديلات والقانون
قد نحدّث هذه الشروط، ويعني الاستمرار في الاستخدام الموافقة عليها. تخضع هذه الشروط لقوانين دولة الإمارات العربية المتحدة.

# التواصل
${owner} — ${email}`;
}
