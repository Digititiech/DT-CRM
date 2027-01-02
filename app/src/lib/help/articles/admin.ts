import type { Article } from "../types";

export const ADMIN: Article[] = [
  {
    slug: "employees", category: "admin", features: ["users"], pages: ["/settings/users"], related: ["who-sees-what", "share-and-transfer", "sign-in"],
    ar: {
      title: "الموظفون والصلاحيات", summary: "أضف موظفاً، وحدد ما يراه وما يفعله، وأوقفه عند المغادرة.", keywords: "موظف جديد اضافة مستخدم صلاحيات مدير حذف موظف ايقاف كلمة مرور دور يوزر",
      body: `
![صفحة الموظفين](team)

## إضافة موظف
1. من [[nav.settings]] › [[settings.menu.users]] اضغط [[settings.addUser]].
2. اكتب الاسم والبريد. اترك كلمة المرور فارغة لتصله دعوة بالبريد.
3. اختر الدور: موظف أو مدير الشركة.
4. حدد صلاحياته وأرقام واتساب التي يعمل عليها.

## الصلاحيات
لكل ميزة ثلاث درجات: [[settings.levels.hidden]] و[[settings.levels.read]] و[[settings.levels.write]]. وتحت بعضها خيارات، مثل التصدير والحذف.

ابدأ بقالب جاهز: [[settings.presets.sales]] أو [[settings.presets.customer_service]] أو [[settings.presets.accounts]]، ثم عدّل. أو انسخ صلاحيات موظف آخر. لا شيء يُطبَّق قبل الحفظ.

## مدير الشركة
يملك كل الصلاحيات، ويمكنك تقييده من الجدول نفسه: أي ميزة تجعلها مخفية تُمنع عنه.

## أرقامه
يرسل من الأرقام المحددة له فقط، ويرى محادثات عملائه كاملة. حدد رقماً افتراضياً للإرسال.

## عند المغادرة
1. انقل عمله من [[settings.reassign.title]].
2. ألغِ تفعيل حسابه، فلا يستطيع الدخول. أو احذفه نهائياً.

لا يُحذف موظف ما زال عنده عملاء أو بطاقات مفتوحة أو أرقام. رسائله السابقة تبقى باسمه.
`,
    },
    en: {
      title: "Employees and permissions", summary: "Add someone, decide what they see and do, and switch them off when they leave.", keywords: "add user employee permissions admin role delete deactivate password staff",
      body: `
![The employees page](team)

## Adding an employee
1. In [[nav.settings]] › [[settings.menu.users]] choose [[settings.addUser]].
2. Enter the name and email. Leave the password empty to send an invitation.
3. Choose the role: employee or company admin.
4. Set permissions and the WhatsApp numbers they work on.

## Permissions
Each feature has three levels: [[settings.levels.hidden]], [[settings.levels.read]] and [[settings.levels.write]]. Some have options under them, such as export and delete.

Start from a preset: [[settings.presets.sales]], [[settings.presets.customer_service]] or [[settings.presets.accounts]], then adjust. Or copy another employee's permissions. Nothing applies before you save.

## Company admins
They have every permission, and you can limit them in the same table: a feature you hide is closed to them.

## Their numbers
They send only from the numbers you choose, and see their own customers' whole chats. Set a default sending number.

## When someone leaves
1. Move their work with [[settings.reassign.title]].
2. Switch the account off so they can't sign in, or delete it for good.

An employee who still has customers, open cards or numbers can't be deleted. Their earlier messages keep their name.
`,
    },
  },
  {
    slug: "company-settings", category: "admin", pages: ["/settings"], related: ["first-day", "finance-setup", "employees"],
    ar: {
      title: "بيانات الشركة والدوام والبريد", summary: "الشعار وساعات العمل والعملة والبريد الذي تخرج منه الدعوات.", keywords: "صيغة التاريخ تاريخ يوم شهر سنة دوام ساعات العمل شعار عملة توقيت بريد smtp جيميل gmail ارشفة اجازة",
      body: `
من [[nav.settings]]. ابحث في أعلى الصفحة عن أي إعداد، أو اضغط / على لوحة المفاتيح.

## بيانات الشركة
الاسم القانوني والرخصة والعنوان والشعار. تظهر على الفواتير والنماذج.

## المنطقة وساعات العمل
- [[settings.general.region_country]]: تحدد العملة والتوقيت ومفتاح الهاتف في كل النماذج وشكل الرقم الضريبي.
- راجع العملة وأيام العمل وساعاتها.
- [[settings.general.region_dateFormat]]: اليوم ثم الشهر ثم السنة ما لم تغيّرها. تُطبَّق على كل الصفحات والمستندات والرسائل.
- [[settings.general.region_sendInHours]]: عند تفعيله تنتظر الرسائل الآلية بداية الدوام. إذا أردت إرسالها في أي وقت، فأوقفه.

الرسائل التي يكتبها الموظف تُرسل فوراً في كل الأحوال.

## العملاء والتوزيع
- [[settings.general.customers_defaultAssignee]].
- [[settings.general.customers_duplicate]].
- [[settings.general.customers_autoArchive]]: البطاقات التي لم تتغير مدة طويلة تنتقل إلى الأرشيف ولا تُحذف.

## البريد
الدعوات والتنبيهات تخرج من بريد المنصة دون أي إعداد. لترسلها من بريد شركتك، أدخل حساب Gmail أو خادماً آخر من [[settings.menu.mail]]، ثم اضغط [[settings.general.mail_test]].

مع Gmail استخدم «كلمة مرور التطبيقات» من حساب Google، لا كلمة مرورك العادية.
`,
    },
    en: {
      title: "Company details, hours and email", summary: "Logo, working hours, currency and the mailbox invitations are sent from.", keywords: "date format day month year working hours logo currency time zone email smtp gmail archive",
      body: `
In [[nav.settings]]. Search for any setting at the top of the page, or press / on the keyboard.

## Company details
Legal name, licence, address and logo. They appear on invoices and forms.

## Region and hours
- [[settings.general.region_country]]: sets the currency, time zone, the phone code in every form, and the form of the tax number.
- Choose the time zone, currency, working days and hours.
- [[settings.general.region_dateFormat]]: day, month, year unless you change it. It applies to every page, document and message.
- [[settings.general.region_sendInHours]]: when on, automatic messages wait for opening time. Turn it off to send at any time.

Messages an employee writes always go at once.

## Customers and distribution
- [[settings.general.customers_defaultAssignee]].
- [[settings.general.customers_duplicate]].
- [[settings.general.customers_autoArchive]]: cards unchanged for a long time move to the archive; they aren't deleted.

## Email
Invitations and alerts go from the platform's mailbox with nothing to set up. To send them from your company's, enter a Gmail account or another server in [[settings.menu.mail]], then choose [[settings.general.mail_test]].

With Gmail use an app password from your Google account, not your usual password.
`,
    },
  },
  {
    slug: "fields-and-tags", category: "admin", features: ["pipelines_setup"], pages: ["/settings/fields"], related: ["set-up-workflows", "customers", "forms"],
    ar: {
      title: "الحقول المخصصة والوسوم", summary: "أضف معلومات خاصة بعملك إلى ملف العميل، ونظّم الوسوم.", keywords: "حقل مخصص خانة جديدة وسم وسوم دمج الوسوم حذف حقل custom field tag",
      body: `
من [[nav.settings]] › [[settings.menu.fields]].

## حقل أم وسم؟
- **الحقل** لمعلومة لها قيمة، مثل تاريخ انتهاء العقد أو المدينة.
- **الوسم** لصفة موجودة أو غير موجودة، مثل «مشترك».

## إضافة حقل
اكتب اسمه بالعربية والإنجليزية، واختر نوعه، ثم [[settings.fieldsPage.save]]. يظهر في ملف العميل والنماذج والتصفية والاستيراد والقوالب.

حقل التاريخ يفيد في الأتمتة، مثل تذكير قبل انتهاء العقد بأسبوع.

## حذف حقل
يختفي من الشاشات فقط، وتبقى القيم محفوظة.

## الوسوم
أعد تسميتها أو احذفها من الصفحة نفسها. إذا أعطيت وسماً اسم وسم موجود، يندمجان. حذف الوسم لا يحذف العملاء.

حقول البطاقات تُضبط من [سير العمل](help:set-up-workflows).
`,
    },
    en: {
      title: "Custom fields and tags", summary: "Add information special to your work to the customer's file, and tidy your tags.", keywords: "custom field new tag merge tags delete field",
      body: `
In [[nav.settings]] › [[settings.menu.fields]].

## Field or tag?
- **A field** is for information with a value, such as a contract end date or city.
- **A tag** is for something a customer is or isn't, such as "subscriber".

## Adding a field
Name it in Arabic and English, choose its type, then [[settings.fieldsPage.save]]. It appears in the customer's file, forms, filters, import and templates.

A date field is useful in automation, such as a reminder a week before a contract ends.

## Deleting a field
It only leaves the screens; the values are kept.

## Tags
Rename or delete them on the same page. Giving a tag the name of another merges the two. Deleting a tag doesn't delete customers.

Card fields are set in [workflows](help:set-up-workflows).
`,
    },
  },
  {
    slug: "privacy", category: "admin", features: [], pages: ["/settings/privacy"], related: ["who-sees-what", "employees", "audit-log"],
    ar: {
      title: "الخصوصية: من يقرأ المحادثات؟", summary: "راجع من يستطيع قراءة المحادثات في شركتك، ومن فتح محادثة ليست لعميله.", keywords: "خصوصية من شاف المحادثة موظف يقرأ محادثات غيره شكوى واتساب الجميع يشوف سرية اطلاع",
      body: `
من [[nav.settings]] › [[settings.menu.privacy]]، لمدير الشركة.

## من يقرأ ماذا
بجانب كل اسم ترى واحدة من هذه:
- **[[settings.team.chats_all]]:** مدير الشركة.
- **[[settings.team.chats_numbers]]:** موظف لديه صلاحية خدمة العملاء. يقرأ محادثة كل عميل كتب على رقم يعمل عليه.
- **[[settings.team.chats_own]]:** الموظف العادي.

لتقليل ما يقرؤه شخص، اضغط اسمه وغيّر دوره إلى موظف، أو ألغِ صلاحية كل محادثات أرقامه.

## من فتح محادثات غيره
يُسجَّل كل من يفتح محادثة عميل مسؤوله شخص آخر، ومنهم المدراء وفريق المنصة. يظهر الاسم والعميل والوقت، مرة كل يوم لكل عميل.

## المالية
الموظف يرى فواتير ومدفوعات العملاء الذين يراهم فقط. أرقام الشركة كلها لمن لديه صلاحية التقارير المالية أو يرى كل العملاء.

## الفحص اليومي
يتأكد النظام كل يوم أن كل موظف يقرأ ما يخصه فقط، ويُنبَّه فريق المنصة فوراً إذا وُجد خلاف.
`,
    },
    en: {
      title: "Privacy: who reads the chats?", summary: "Review who can read chats in your company, and who opened a chat that is not their customer's.", keywords: "privacy who saw the chat employee reads other chats complaint everyone can see confidential",
      body: `
In [[nav.settings]] › [[settings.menu.privacy]], for company admins.

## Who reads what
Next to each name you see one of these:
- **[[settings.team.chats_all]]:** a company admin.
- **[[settings.team.chats_numbers]]:** an employee with the customer service permission. They read the chat of every customer who wrote to a number they work on.
- **[[settings.team.chats_own]]:** an ordinary employee.

To reduce what someone reads, press their name and change their role to employee, or take away all chats on their numbers.

## Who opened other people's chats
Everyone who opens the chat of a customer owned by someone else is recorded, admins and the platform's team included. You see the name, the customer and the time, once a day per customer.

## Finance
An employee sees the invoices and payments of the customers they can see. The whole company's figures are for whoever has the finance reports permission or sees all customers.

## The daily check
Every day the program checks that each employee reads only what is theirs, and alerts the platform's team at once if something differs.
`,
    },
  },
  {
    slug: "audit-log", category: "admin", features: ["audit"], pages: ["/settings/audit"], related: ["employees", "merge-archive-delete"],
    ar: {
      title: "سجل التدقيق", summary: "من فعل ماذا ومتى.", keywords: "من حذف من غير سجل العمليات تتبع مراقبة الموظفين audit log",
      body: `
من [[nav.settings]] › [[settings.menu.audit]]، لمدير الشركة.

صفِّ حسب العنصر أو المستخدم لتعرف مثلاً:
- من حذف عميلاً أو غيّر مسؤوله.
- من عدّل صلاحيات موظف أو إعدادات الشركة.
- من ألغى دفعة، والسبب الذي كتبه.

السجل للقراءة فقط، ولا يستطيع أحد تعديله من البرنامج. وإذا دخل فريق المنصة إلى شركتك للمساعدة، يُسجَّل دخوله أيضاً.
`,
    },
    en: {
      title: "The audit log", summary: "Who did what, and when.", keywords: "audit log who deleted who changed history track staff",
      body: `
In [[nav.settings]] › [[settings.menu.audit]], for company admins.

Filter by item or user to find out, for example:
- Who deleted a customer or changed the owner.
- Who changed an employee's permissions or the company settings.
- Who voided a payment, and the reason they wrote.

The log is read-only and nobody can change it in the program. If the platform's team enters your company to help, that is recorded too.
`,
    },
  },
  {
    slug: "integrations", category: "connect", features: ["api"], pages: ["/settings/integrations"], related: ["webhooks", "api", "forms"],
    ar: {
      title: "الربط مع برامج أخرى", summary: "ما المتاح الآن، وكيف تطلب ربطاً غير موجود.", keywords: "mcp خادم mcp كلود claude chatgpt ذكاء اصطناعي وكيل ربط تكامل زابير zapier اودو odoo google جوجل محاسبة برنامج اخر موقع",
      body: `
من [[nav.settings]] › [[settings.menu.integrations]] ترى كل برنامج وحالته: مربوط، أو غير مربوط بعد، أو جزء من النظام. وما تحت [[integrations.laterTitle]] لا يعمل الآن.

## أي طريقة تناسبك؟
- **تريد نموذجاً في موقعك:** استخدم [كود التضمين](help:forms). لا يحتاج مبرمجاً.
- **تريد إبلاغ برنامج آخر بما يحدث:** استخدم [Webhooks](help:webhooks).
- **تريد أن يضيف برنامجك العملاء أو يقرأ البيانات:** استخدم [الـAPI](help:api).

- **تريد أن يعمل Claude أو ChatGPT أو وكيل ذكي على بياناتك:** استخدم [الـAPI](help:api). لا يوجد خادم MCP جاهز حالياً.

## ربط غير موجود
اضغط [[integrations.ask]] واكتب ما تحتاجه. نرتب الأولويات حسب الطلبات.
`,
    },
    en: {
      title: "Connecting other programs", summary: "What is available now, and how to ask for one that isn't.", keywords: "mcp mcp server claude chatgpt ai agent integration connect zapier odoo google accounting website other software",
      body: `
In [[nav.settings]] › [[settings.menu.integrations]] you see each program and its state: linked, not linked yet, or part of the program. What is under [[integrations.laterTitle]] does not work now.

## Which way suits you?
- **A form on your website:** use the [embed code](help:forms). No developer needed.
- **Telling another program what happens here:** use [webhooks](help:webhooks).
- **Your program adds customers or reads data:** use the [API](help:api).

- **Claude, ChatGPT or another AI agent working on your data:** use the [API](help:api). There is no ready MCP server at present.

## A connection that isn't there
Choose [[integrations.ask]] and write what you need. We set priorities by what companies ask for.
`,
    },
  },
  {
    slug: "meta", category: "connect", features: ["meta"], pages: ["/settings/integrations/meta"], related: ["integrations", "inbox"],
    ar: {
      title: "ربط إنستغرام وصفحة فيسبوك", summary: "تسجيل دخول Meta الرسمي، واختيار ما تربطه، وإصلاح الربط المنقطع.", keywords: "انستقرام انستا إنستغرام فيسبوك ماسنجر ميتا meta محفظة بورتفوليو business portfolio لم تشارك صفحة ربط منقطع تعليقات",
      body: `
الربط لمدير الشركة فقط. تحتاج حساب إنستغرام احترافياً (أعمال أو منشئ محتوى)، فالحساب الشخصي لا يُربط. إذا لم تجد الصفحة في إعداداتك، فالتكامل لم يُفتح لشركتك بعد.

## الربط
1. من [[nav.settings]] افتح [[settings.menu.meta]].
2. اضغط [[meta.signIn]]. تفتح صفحة Meta الرسمية، ولا نرى كلمة مرورك.
3. اختر الصفحات والحسابات ووافق على الصلاحيات، ثم تعود إلى البرنامج.
4. حدد الوحدات لكل حساب، واضغط [[meta.link]].

إذا ظهر «[[meta.m_waiting_approval]]»، فالوحدة تنتظر موافقة Meta ولا يمكن تفعيلها بعد.

## الصفحة ملك محفظة أخرى
اختر في نافذة Meta المحفظة المالكة للصفحة، أياً كان اسمها. إن ظهرت الصفحة معطّلة فأنت داخل محفظة لا تملكها: ارجع خطوة واختر المالكة. حدد الصفحة وحساب إنستغرام المرتبط بها معاً.

## قالت Meta «متصل» ولم يظهر شيء هنا
تظهر أعلى الصفحة رسالة بالسبب والخطوة التالية، وتحتها [[meta.log]]: المحفظة، وما وصلنا، وما رُفض ولماذا. اضغط [[meta.copy]] وأرسله إلى الدعم إن احتجت. لا يحوي كلمة مرور ولا رمز وصول.

## الحساب مربوط بشركة أخرى
كل صفحة أو حساب يُربط بشركة واحدة في البرنامج. فك ربطه من الشركة الأولى، ثم اربطه هنا.

## الربط منقطع
يحدث إذا غيّرت كلمة مرورك في Meta أو سحبت الصلاحية. اضغط [[meta.reconnect]]، ومحادثاتك محفوظة. وللتأكد في أي وقت اضغط [[meta.test]].

## فك الربط
اضغط [[meta.unlink]] واكتب الكلمة المطلوبة. يتوقف الاستقبال والإرسال فوراً ويُحذف رمز الوصول، وتبقى المحادثات السابقة.
`,
    },
    en: {
      title: "Linking Instagram and a Facebook page", summary: "Meta's official sign-in, choosing what to link, and fixing a link that stopped.", keywords: "instagram insta facebook messenger meta business portfolio nothing shared page link disconnected comments",
      body: `
Only the company admin can link. You need a professional Instagram account (business or creator); a personal one can't be linked. If the page is not in your settings, the integration is not open for your company yet.

## Linking
1. In [[nav.settings]] open [[settings.menu.meta]].
2. Press [[meta.signIn]]. Meta's own page opens; we never see your password.
3. Choose the pages and accounts, accept the permissions, and you return to the program.
4. Tick the modules for each account and press [[meta.link]].

If you see “[[meta.m_waiting_approval]]”, the module is waiting for Meta and can't be switched on yet.

## The page belongs to another portfolio
In Meta's window choose the portfolio that owns the page, whichever it is. If the page is greyed out, you are in a portfolio that doesn't own it: go back a step and choose the owner. Tick the page and its Instagram account together.

## Meta said “connected” and nothing shows here
A message at the top gives the reason and the next step. Below it is the [[meta.log]]: the portfolio, what reached us, and what was refused and why. Press [[meta.copy]] and send it to support if you need to. It holds no password and no access token.

## The account is linked to another company
A page or account is linked to one company in the program. Unlink it there, then link it here.

## The link stopped
This happens when you change your Meta password or withdraw a permission. Press [[meta.reconnect]]; your chats are kept. To check at any time, press [[meta.test]].

## Unlinking
Press [[meta.unlink]] and type the word. Receiving and sending stop at once and the access token is deleted. Past chats stay.
`,
    },
  },
  {
    slug: "webhooks", category: "connect", pages: ["/settings/integrations/webhooks"], related: ["api", "integrations"],
    ar: {
      title: "Webhooks: أبلغ أنظمتك بما يحدث", summary: "يرسل البرنامج الحدث إلى رابطك لحظة وقوعه.", keywords: "ويب هوك webhook اشعار رابط حدث توقيع hmac n8n make",
      body: `
## الإعداد
1. من [[integrations.wh_title]] اضغط [[integrations.wh_new]].
2. اكتب رابطاً عاماً يبدأ بـ https واختر الأحداث.
3. انسخ [[integrations.wh_secret]]. يظهر مرة واحدة فقط.
4. اضغط [[integrations.wh_test]] وتأكد أن النتيجة [[integrations.st_done]].

## التحقق من المرسل
كل طلب يحمل الترويسة \`X-DTCRM-Signature\` وفيها الوقت وتوقيع HMAC-SHA256. تحقق منه في نظامك وارفض ما لا يطابق.

## إذا فشل الإرسال
يعيد البرنامج المحاولة 6 مرات على فترات متباعدة. بعد 50 محاولة فاشلة متتالية يتوقف الرابط وحده، فأصلحه ثم شغّله. وسجل الإرسال يبقى 30 يوماً.

> قد يصل الحدث نفسه مرتين عند إعادة المحاولة. اجعل نظامك يتجاهل المكرر.
`,
    },
    en: {
      title: "Webhooks: tell your systems what happens", summary: "The program sends an event to your address the moment it happens.", keywords: "webhook event notify url signature hmac n8n make",
      body: `
## Setting up
1. Under [[integrations.wh_title]] choose [[integrations.wh_new]].
2. Enter a public address starting with https and choose the events.
3. Copy the [[integrations.wh_secret]]. It is shown once only.
4. Choose [[integrations.wh_test]] and check the result is [[integrations.st_done]].

## Checking the sender
Every request carries the \`X-DTCRM-Signature\` header with the time and an HMAC-SHA256 signature. Check it in your system and refuse what doesn't match.

## When sending fails
The program tries 6 times with growing gaps. After 50 failures in a row the address is switched off; fix it and switch it on. The sending log is kept for 30 days.

> The same event may arrive twice after a retry. Have your system ignore repeats.
`,
    },
  },
  {
    slug: "api", category: "connect", pages: ["/settings/integrations/api"], related: ["webhooks", "integrations"],
    ar: {
      title: "الـAPI للمبرمجين", summary: "أنشئ مفتاحاً بصلاحيات محددة، وأرسل المرجع إلى مبرمجك.", keywords: "mcp خادم mcp وكيل ذكي كلود claude chatgpt ذكاء اصطناعي api مفتاح مبرمج مطور ربط برمجي token rest",
      body: `
## إنشاء مفتاح
1. من [[integrations.api_title]] اضغط [[integrations.api_new]].
2. سمّه باسم النظام الذي سيستخدمه، واختر أقل صلاحيات تكفيه.
3. انسخه فوراً. يظهر مرة واحدة.

! المفتاح مثل كلمة المرور. لا تضعه في صفحة موقع أو تطبيق هاتف. إذا انكشف، فاضغط [[integrations.api_revoke]] وأنشئ غيره.

## للمبرمج
المرجع الكامل بكل الطلبات والأمثلة في [صفحة المطوّرين](/developers)، وهي عامة لا تحتاج دخولاً.
- الحد 120 طلباً في الدقيقة لكل مفتاح.
- الرسائل تدخل قائمة الإرسال ولا تخرج فوراً، ولا تصل من فعّل عدم الإزعاج.
- يستطيع إنشاء الحقول والنماذج وقراءة إرسالياتها، لكل منها صلاحية منفصلة: \`fields:write\` و\`forms:write\` و\`submissions:read\`.
- الرد \`403 not_in_plan\` يعني أن الميزة ليست في باقة الشركة.

## MCP والوكلاء الأذكياء
لا يوجد خادم MCP جاهز لـ DT-CRM حالياً. يستطيع مبرمجك أن يبني واحداً فوق الـAPI، أو يعطي الوكيل مفتاحاً يستخدم به الطلبات مباشرة.

! أعطِ الوكيل مفتاحاً خاصاً به بأقل صلاحيات، وابدأ بالقراءة فقط. ما يكتبه يشغّل الأتمتة عندك كأي تعديل آخر. ألغِ المفتاح عندما ينتهي العمل.
`,
    },
    en: {
      title: "The API, for developers", summary: "Create a key with limited permissions and send your developer the reference.", keywords: "mcp mcp server ai agent claude chatgpt api key developer token rest programming",
      body: `
## Creating a key
1. Under [[integrations.api_title]] choose [[integrations.api_new]].
2. Name it after the system that will use it, and choose the fewest permissions that do.
3. Copy it at once. It is shown only once.

! A key is like a password. Don't put it in a web page or phone app. If it leaks, choose [[integrations.api_revoke]] and create another.

## For the developer
The full reference with every request and examples is on the [developers page](/developers), which is public.
- The limit is 120 requests a minute per key.
- Messages join the sending queue rather than leaving at once, and never go to customers with do not disturb.
- They can create fields and forms and read submissions, each with its own permission: \`fields:write\`, \`forms:write\` and \`submissions:read\`.
- The answer \`403 not_in_plan\` means the company's package doesn't include the feature.

## MCP and AI agents
DT-CRM has no ready MCP server at present. Your developer can build one on top of the API, or give the agent a key to make the requests itself.

! Give the agent a key of its own with the fewest permissions, and start with reading only. What it writes starts your automation like any other change. Revoke the key when the work is done.
`,
    },
  },
];
