import type { Article } from "../types";

export const CUSTOMERS: Article[] = [
  {
    slug: "customers", category: "customers", features: ["contacts"], pages: ["/contacts"], related: ["lists-and-filters", "import-customers", "merge-archive-delete", "fields-and-tags"],
    ar: {
      title: "ملف العميل", summary: "إضافة عميل، وتعديل بياناته، وقراءة تاريخه كاملاً.", keywords: "زبون زباين عميل جديد اضافة بيانات تعديل رقم الهاتف وسم تاريخ سجل",
      body: `
العميل يُضاف وحده عندما يكتب على واتساب أو يرسل نموذجاً. ولإضافته يدوياً: [[nav.contacts]] › [[contacts.new]].

![ملف العميل](customer)

## ما في الملف
- [[contacts.profile.fields]]: الحقول التي تحددها شركتك.
- [[contacts.profile.requests]]: بطاقاته المفتوحة والمغلقة.
- [[contacts.profile.tasks]]: ما يجب عمله له.
- المالية: عروضه وفواتيره، إذا كانت الميزة متاحة لك.
- [[contacts.history]]: كل ما حدث معه بالترتيب.

## تعديل البيانات
اضغط [[contacts.profile.editData]]. إذا غيّرت رقم الهاتف، تُربط به رسائل واتساب القادمة من الرقم الجديد.

إذا ظهر أن الرقم مسجل لعميل آخر، فهما غالباً الشخص نفسه. استخدم [الدمج](help:merge-archive-delete).

## الوسوم
الوسم كلمة تصنّف بها العملاء، مثل «مشترك» أو «مهتم». أضفها من الملف، ثم صفِّ بها أو ابنِ عليها حملة أو أتمتة.

## عدم الإزعاج
عند تفعيل [[contacts.dnd]] لا تصل العميل حملات ولا رسائل آلية. الموظف يستطيع مراسلته يدوياً. ويُفعَّل وحده إذا كتب العميل كلمة الإيقاف.
`,
    },
    en: {
      title: "The customer's file", summary: "Add a customer, edit their data and read their whole history.", keywords: "customer contact client add new edit data phone tag history profile do not disturb",
      body: `
A customer is added by itself when they write on WhatsApp or submit a form. To add one by hand: [[nav.contacts]] › [[contacts.new]].

![A customer's file](customer)

## What the file holds
- [[contacts.profile.fields]]: the fields your company chose.
- [[contacts.profile.requests]]: open and closed cards.
- [[contacts.profile.tasks]]: what has to be done for them.
- Finance: their quotes and invoices, if you have that feature.
- [[contacts.history]]: everything that happened, in order.

## Editing data
Choose [[contacts.profile.editData]]. If you change the phone, WhatsApp messages from the new number go to this customer.

If it says the number belongs to another customer, they are probably the same person. Use [merge](help:merge-archive-delete).

## Tags
A tag is a word you sort customers by, such as "subscriber" or "interested". Add it in the file, then filter by it or build a campaign or automation on it.

## Do not disturb
With [[contacts.dnd]] on, the customer gets no campaigns and no automatic messages. Employees can still write by hand. It turns on by itself when the customer writes a stop word.
`,
    },
  },
  {
    slug: "import-customers", category: "customers", pages: ["/contacts/import"], related: ["customers", "fields-and-tags"],
    ar: {
      title: "استيراد العملاء من Excel أو CSV", summary: "ارفع ملفك، وراجع الأعمدة والنتيجة، ثم قرّر قبل أن يُحفظ شيء.", keywords: "استيراد اكسل xlsx قالب مكرر تكرار تقرير الاخطاء اعمدة excel csv رفع ملف قائمة عملاء نقل بيانات الاسماء تطلع رموز غريبة",
      body: `
## الخطوات
1. من [[nav.contacts]] اضغط [[contacts.importLink]].
2. اختر ملف Excel بصيغة xlsx أو ملف CSV، ثم [[contacts.import.read]]. القالب الجاهز اختياري: [[contacts.import.download]].
3. راجع ما يقابل كل عمود. عمود الهاتف إلزامي، وما لا تختار له بياناً لا يُستورد.
4. اضغط [[contacts.import.check]]. ترى عدد الجدد، والموجودين عندك، وما لن يُستورد وسببه.
5. قرّر ما يحدث للموجودين، ثم استورد.

![مراجعة الملف قبل الاستيراد](import)

## العميل الموجود
يُعرف بالهاتف، وبالبريد أيضاً إذا كانت قاعدة التكرار في شركتك تشمله. لا يُضاف مرتين أبداً، وأنت تختار:
- [[contacts.import.d_skip]]: لا يتغير فيه شيء.
- [[contacts.import.d_fill]]: تُملأ الخانات الفارغة وتُضاف الوسوم.
- [[contacts.import.d_overwrite]]: ما في الملف يحل محل المسجَّل. الخانة الفارغة لا تمسح شيئاً، والمسؤول لا يتغير.

## قواعد الملف
- تُقرأ الورقة الأولى، وأول صف فيها هو العناوين.
- الأرقام المحلية تأخذ رمز دولة شركتك. لأرقام الدول الأخرى اكتب الرمز.
- افصل بين الوسوم بفاصلة أو بعلامة |.
- في عمود المسؤول اكتب اسم الموظف أو بريده كما في حسابه.
- الحد 20,000 عميل و10 ميغابايت في الملف الواحد.

## تقرير الأخطاء
بعد الاستيراد اضغط [[contacts.import.report]]. فيه رقم كل صف كما يظهر في Excel والسبب: هاتف ناقص أو خاطئ، أو مكرر في الملف، أو قيمة ليست من خيارات الحقل. صحّح الصفوف وارفعها وحدها.

## مشاكل شائعة
- **الملف بصيغة xls القديمة:** افتحه في Excel واحفظه بصيغة xlsx.
- **الأسماء العربية تظهر رموزاً:** ارفع ملف xlsx نفسه بدل CSV.
`,
    },
    en: {
      title: "Import customers from Excel or CSV", summary: "Upload your file, check the columns and the outcome, then decide before anything is saved.", keywords: "import excel xlsx template duplicates error report columns mapping csv upload file list customers move data strange characters",
      body: `
## Steps
1. On [[nav.contacts]] choose [[contacts.importLink]].
2. Pick an Excel file (xlsx) or a CSV file, then [[contacts.import.read]]. The ready template is optional: [[contacts.import.download]].
3. Check what each column is. The phone column is required, and columns left without a choice are not imported.
4. Choose [[contacts.import.check]]. You see how many are new, how many you already have, and what is left out and why.
5. Decide what happens to those already there, then import.

![Checking the file before importing](import)

## Customers who already exist
They are known by phone, and by email too if your company's duplicate rule includes it. Nobody is ever added twice, and you choose:
- [[contacts.import.d_skip]]: nothing about them changes.
- [[contacts.import.d_fill]]: empty fields are filled and tags added.
- [[contacts.import.d_overwrite]]: what is in the file replaces what is recorded. An empty cell erases nothing, and the owner does not change.

## Rules for the file
- The first sheet is read, and its first row holds the headings.
- Local numbers get your company's country code. For other countries include the code.
- Separate tags with a comma or |.
- In the owner column write the employee's name or email as in their account.
- Up to 20,000 customers and 10 MB per file.

## The error report
After importing choose [[contacts.import.report]]. It lists each row by its number in Excel and the reason: a missing or wrong phone, a repeat in the file, or a value that isn't one of the field's choices. Correct those rows and upload them on their own.

## Common problems
- **The file is in the old xls format:** open it in Excel and save it as xlsx.
- **Arabic names show as strange characters:** upload the xlsx file itself instead of a CSV.
`,
    },
  },
  {
    slug: "lists-and-filters", category: "customers", features: ["tags"], pages: ["/contacts/lists"], related: ["bulk-actions", "campaigns", "flows"],
    ar: {
      title: "التصفية والقوائم الذكية", summary: "ابحث عن أي مجموعة من العملاء، واحفظها قائمة تتحدث وحدها.", keywords: "فلتر فلترة بحث قائمة ذكية تبويب تصفية متقدمة عملاء لم يردوا",
      body: `
## تصفية سريعة
في [[nav.contacts]] صفِّ بالوسم والمسؤول والرقم وآخر نشاط. النتائج تتغير أثناء الاختيار.

## التصفية المتقدمة
اضغط [[contacts.rules.button]] ثم [[contacts.rules.add]]. تجمع بين:
- بيانات العميل وحقوله المخصصة.
- بطاقاته: سير العمل والمرحلة والحالة.
- محادثاته: آخر رسالة منه، أو ينتظر رداً.
- النماذج والمهام والحملات.

اختر [[contacts.rules.m_all]] أو [[contacts.rules.m_any]] لتحديد طريقة الجمع.

### مثال: عملاء سكتوا
آخر رسالة منه «أقدم من» 30 يوماً، ولديه بطاقة «مفتوحة».

## حفظ قائمة ذكية
بعد التطبيق اضغط [[contacts.lists.save]]. القائمة تحفظ الشروط لا الأسماء، فيدخلها ويخرج منها العملاء تلقائياً.

رتب القوائم وشاركها من [[nav.settings]] › [[settings.menu.lists]]. واختر [[contacts.manage.pinned]] لتظهر أعلى صفحة العملاء.

القائمة تصلح جمهوراً لحملة أو لمسار أتمتة.
`,
    },
    en: {
      title: "Filters and smart lists", summary: "Find any group of customers and save it as a list that updates itself.", keywords: "filter search smart list tab advanced filter segment customers not replying",
      body: `
## Quick filters
On [[nav.contacts]] filter by tag, owner, number and last activity. Results change as you choose.

## Advanced filter
Choose [[contacts.rules.button]], then [[contacts.rules.add]]. You can combine:
- Customer data and custom fields.
- Their cards: workflow, stage and status.
- Their chats: last message from them, or waiting for a reply.
- Forms, tasks and campaigns.

Choose [[contacts.rules.m_all]] or [[contacts.rules.m_any]] for how rules combine.

### Example: customers who went quiet
Last message from them "older than" 30 days, and has an "open" card.

## Saving a smart list
After applying, choose [[contacts.lists.save]]. The list keeps the rules, not the names, so customers enter and leave it by themselves.

Order and share lists in [[nav.settings]] › [[settings.menu.lists]]. Choose [[contacts.manage.pinned]] to show one on top of the customers page.

A list can be the audience of a campaign or an automation flow.
`,
    },
  },
  {
    slug: "bulk-actions", category: "customers", related: ["lists-and-filters", "campaigns"],
    ar: {
      title: "إجراء على عدة عملاء معاً", summary: "تعيين مسؤول أو وسم أو أرشفة أو حملة لمن تحددهم.", keywords: "تحديد الكل جماعي دفعة واحدة تعديل عدة عملاء وسم مجموعة تصدير",
      body: `
1. صفِّ العملاء في [[nav.contacts]].
2. حدد من تريد. ولتحديد كل النتائج لا هذه الصفحة فقط، استخدم خيار تحديد كل النتائج الذي يظهر بعد تحديد الصفحة.
3. اختر الإجراء من الشريط أسفل الشاشة.

## الإجراءات
- [[contacts.pick.owner]]
- [[contacts.pick.tagAdd]] أو [[contacts.pick.tagRemove]]
- [[contacts.pick.campaign]]: حملة جديدة لهم، أو إضافتهم إلى مسودة.
- [[contacts.pick.archive]]
- [[contacts.pick.dndOn]]
- الحذف النهائي، بعد كتابة كلمة التأكيد.

## البطاقات أيضاً
لوحة [[nav.work]] فيها التحديد نفسه: نقل مرحلة، وإغلاق بسبب، وتعيين، وأرشفة، وتصدير.

> عندما تغيّر كل نتائج البطاقات دفعة واحدة، لا تعمل الأتمتة عليها. هذا مقصود حتى لا تنطلق مئات الرسائل.

## التصدير
اضغط [[contacts.export]] لتنزيل النتائج في ملف. يحتاج صلاحية منفصلة.
`,
    },
    en: {
      title: "Acting on many customers at once", summary: "Set an owner, tag, archive or start a campaign for the customers you pick.", keywords: "select all bulk batch edit many customers tag export",
      body: `
1. Filter customers on [[nav.contacts]].
2. Pick the ones you want. To pick every result and not just this page, use the option that appears after picking the page.
3. Choose the action in the bar at the bottom.

## Actions
- [[contacts.pick.owner]]
- [[contacts.pick.tagAdd]] or [[contacts.pick.tagRemove]]
- [[contacts.pick.campaign]]: a new one for them, or add them to a draft.
- [[contacts.pick.archive]]
- [[contacts.pick.dndOn]]
- Delete for good, after typing the confirmation word.

## Cards too
The [[nav.work]] board has the same picking: move stage, close with a reason, assign, archive and export.

> When you change all card results at once, automation does not run on them. This is on purpose, so hundreds of messages don't go out.

## Export
Choose [[contacts.export]] to download the results as a file. It needs its own permission.
`,
    },
  },
  {
    slug: "merge-archive-delete", category: "customers", related: ["customers", "audit-log"],
    ar: {
      title: "دمج عميل مكرر وأرشفته وحذفه", summary: "الفرق بين الثلاثة، ومتى تستخدم كل واحد.", keywords: "تكرار مكرر دمج حذف مسح ارشيف استرجاع خصوصية طلب حذف بيانات",
      body: `
## الدمج: الشخص نفسه مسجل مرتين
1. افتح الملف الذي تريد إبقاءه.
2. اضغط [[contacts.profile.merge]] واكتب رقم العميل المكرر.

تنتقل المحادثات والبطاقات والوسوم إلى الملف الباقي، ثم يُحذف المكرر. رقمه وبريده يبقيان في الملف، فما يكتبه منهما لاحقاً يصل إلى المحادثة نفسها، ويصله ردك على الرقم الذي كتب منه. عند اختلاف البيانات تبقى بيانات الملف الذي فتحته.

## الأرشفة: إخفاء دون حذف
اضغط [[contacts.profile.archive]]. يختفي من القوائم، وتجده في تبويب [[contacts.views.archived]]. ويمكن إرجاعه في أي وقت.

## الحذف: نهائي
[[contacts.profile.delete]] يحذف العميل ومحادثاته وبطاقاته ومهامه من البرنامج. استخدمه عندما يطلب العميل حذف بياناته.

! الحذف لا رجعة فيه، ويطلب منك كتابة كلمة للتأكيد. إذا كنت تريد إخفاءه فقط، فاستخدم الأرشفة.

## منع التكرار
من [[nav.settings]] › [[settings.menu.customers]] تحدد متى يُعتبر مرسل النموذج عميلاً موجوداً: بالهاتف، أو البريد، أو أحدهما.
`,
    },
    en: {
      title: "Merging, archiving and deleting a customer", summary: "How the three differ and when to use each.", keywords: "duplicate merge delete remove archive restore privacy data deletion request",
      body: `
## Merge: the same person twice
1. Open the file you want to keep.
2. Choose [[contacts.profile.merge]] and enter the duplicate's phone number.

Chats, cards and tags move to the file you keep, then the duplicate is deleted. Its phone and email stay on the file, so what they write from it later joins the same chat, and your answer goes back to the phone they used. Where data differs, the file you opened wins.

## Archive: hide without deleting
Choose [[contacts.profile.archive]]. The customer leaves the lists and is found in the [[contacts.views.archived]] tab. You can bring them back at any time.

## Delete: for good
[[contacts.profile.delete]] removes the customer and their chats, cards and tasks from the program. Use it when a customer asks for their data to be deleted.

! Deleting cannot be undone, and asks you to type a word to confirm. To only hide someone, archive them.

## Preventing duplicates
In [[nav.settings]] › [[settings.menu.customers]] you decide when someone submitting a form counts as an existing customer: by phone, email, or either.
`,
    },
  },
];
