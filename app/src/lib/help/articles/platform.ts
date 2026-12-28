import type { Article } from "../types";

/** Seen by the platform's own team only. */
export const PLATFORM: Article[] = [
  {
    slug: "platform-companies", category: "platform", platform: true, pages: ["/platform", "/platform/companies", "/platform/bin"], related: ["platform-plans", "platform-house", "platform-demo"],
    ar: {
      title: "إدارة الشركات المشتركة", summary: "إنشاء شركة، والدخول إليها، وإيقافها، وحذفها.", keywords: "شركة جديدة مشترك ايقاف مؤقت تجميد حذف استعادة دخول شركة",
      body: `
## شركة جديدة
1. من [[platform.nav.companies]] اضغط [[platform.companiesPage.new]].
2. اكتب الاسم والرمز وبريد المالك، واختر الباقة وأيام التجربة.
3. تصل المالك دعوة يختار منها كلمة مروره.

القيم الافتراضية تُضبط من [[platform.config.title]] › [[platform.config.tab_companies]].

## الدخول إلى شركة
[[platform.companiesPage.enter]] يدخلك إليها للمساعدة، ويظهر شريط تنبيه طوال وجودك. كل عملية تُسجَّل.

## الحالات
- **إيقاف مؤقت:** يتوقف العد، وتُمدد التواريخ بمدة التوقف عند الاستئناف.
- **إيقاف نهائي:** تبقى البيانات، ويمكن التفعيل في أي وقت.
- **إيقاف تلقائي:** بعد انتهاء الاشتراك ومهلته.

الشركة المتوقفة لا يدخلها موظفوها ولا ترسل رسائل.

## الحذف
تنتقل الشركة إلى [[platform.nav.bin]]، ويمكن استعادتها حتى تنتهي مدة الاحتفاظ. بعدها تُحذف نهائياً.
`,
    },
    en: {
      title: "Managing subscriber companies", summary: "Create a company, enter it, stop it and delete it.", keywords: "new company tenant pause suspend delete restore enter",
      body: `
## A new company
1. In [[platform.nav.companies]] choose [[platform.companiesPage.new]].
2. Enter the name, code and owner's email, and choose the package and trial days.
3. The owner gets an invitation to choose a password.

Defaults are set in [[platform.config.title]] › [[platform.config.tab_companies]].

## Entering a company
[[platform.companiesPage.enter]] takes you in to help, with a banner showing the whole time. Everything is logged.

## States
- **Paused:** the clock stops, and dates move by the length of the pause on resuming.
- **Stopped:** data is kept and it can be reactivated at any time.
- **Suspended automatically:** after the subscription and its grace period end.

Staff of a stopped company can't sign in and it sends no messages.

## Deleting
The company moves to [[platform.nav.bin]] and can be restored until the keeping period ends. Then it is deleted for good.
`,
    },
  },
  {
    slug: "platform-plans", category: "platform", platform: true, pages: ["/platform/plans"], related: ["platform-companies"],
    ar: {
      title: "الباقات والأسعار والعروض", summary: "ما تشمله كل باقة، وحدودها، وسعرها.", keywords: "باقة باقات اسعار عرض تخفيض حدود اضافي مميزات شريك مجاني",
      body: `
من [[platform.nav.plans]].

## المزايا
حدد لكل باقة ما تشمله. الأتمتة البسيطة والمتقدمة منفصلتان، وللمتقدمة أجزاء تختارها وحدها: المواعيد، والفروع، والفوترة الآلية، والـAPI.

! الخيار [[platform.plans.applyNow]] مفعّل من البداية. اتركه ليصل التغيير إلى المشتركين الحاليين، أو أزله ليشمل الجدد فقط.

## الحدود والأسعار
- حد المستخدمين والأرقام، وسعر شهري وسنوي.
- سعر الرقم الإضافي والمستخدم الإضافي. ما يشتريه المشترك فوق باقته يُكتب في صفحة شركته، ويبقى عند تغيير الباقة.

## العرض
فعّل [[platform.plans.offer]] واكتب اسمه وسعره وآخر يوم له. ينتهي وحده.

## باقة الشريك
[[platform.plans.billing_free]]: لا تنتهي ولا تتوقف تلقائياً.
`,
    },
    en: {
      title: "Packages, prices and offers", summary: "What each package includes, its limits and its price.", keywords: "package plan price offer discount limits extra features partner free",
      body: `
In [[platform.nav.plans]].

## Features
Tick what each package includes. Simple and advanced automation are separate, and advanced has parts you choose one by one: times, branches, automatic billing and the API.

! [[platform.plans.applyNow]] is ticked from the start. Leave it so changes reach current subscribers, or clear it to affect new ones only.

## Limits and prices
- A limit of users and numbers, and monthly and yearly prices.
- Prices of an extra number and an extra user. What a subscriber buys on top is entered on their company's page and survives a package change.

## Offers
Turn on [[platform.plans.offer]] and enter its name, price and last day. It ends by itself.

## The partner package
[[platform.plans.billing_free]]: it never ends or stops by itself.
`,
    },
  },
  {
    slug: "platform-house", category: "platform", platform: true, related: ["platform-companies", "platform-team"],
    ar: {
      title: "CRM المنصة: عملاؤك أنت", summary: "شركتك الخاصة داخل البرنامج، ومنها تتابع المشتركين والمبيعات.", keywords: "crm المنصة مشتركين مبيعات تجديد دعم عميل محتمل بريد الدعم",
      body: `
افتحها من [[platform.nav.house]]. كل مشترك يظهر فيها عميلاً، وحالته وباقته وتواريخه تتحدث وحدها.

## سير العمل الجاهز
- العملاء المحتملون: عند الفوز تُنشئ الشركة من البطاقة نفسها.
- التهيئة، ثم حسابات المشتركين.
- التجديدات: تُفتح بطاقة لكل موعد تجديد.
- الدعم.

## ما لا تراه
بيانات اشتراك الشركة فقط. لا يظهر أي شيء من عملائها ولا محادثاتها.

## البريد
من [[nav.settings]] › [[settings.menu.email]] داخل هذه الشركة تربط صندوق الدعم، فتصل الرسائل إلى [[nav.inbox]] وترد منها.
`,
    },
    en: {
      title: "The platform CRM: your own customers", summary: "Your own company inside the program, for following subscribers and sales.", keywords: "platform crm subscribers sales renewal support prospect support mailbox",
      body: `
Open it from [[platform.nav.house]]. Every subscriber is a customer in it, and their status, package and dates update by themselves.

## Ready workflows
- Prospects: when won, you create the company from the card itself.
- Onboarding, then subscriber accounts.
- Renewals: a card opens for each renewal date.
- Support.

## What you don't see
Only the company's subscription data. Nothing of its customers or chats appears.

## Email
In [[nav.settings]] › [[settings.menu.email]] inside this company you link the support mailbox; messages arrive in [[nav.inbox]] and you reply from there.
`,
    },
  },
  {
    slug: "platform-demo", category: "platform", platform: true, related: ["platform-companies"],
    ar: {
      title: "الحساب التجريبي للعرض", summary: "شركة ببيانات مخترعة تعرضها على العملاء دون أن تخرج منها رسالة.", keywords: "ديمو demo تجربة عرض للعملاء رابط زائر بيانات وهمية",
      body: `
يُنشأ من [[platform.nav.companies]]، وفيه عملاء ومحادثات وبطاقات مخترعة.

## ما هو آمن فيه
- لا تخرج منه رسالة ولا بريد.
- لا يمكن ربط رقم حقيقي به ولا إطلاق حملة.
- لا يُحسب ضمن المشتركين.

## رابط الزائر
مغلق من البداية. عند تفعيله يدخل من يحمل الرابط مدة 8 ساعات دون كلمة مرور، ويعود الحساب إلى بياناته الأصلية كل يوم.

> لا تكتب فيه بيانات حقيقية. كل من معه الرابط يراها.
`,
    },
    en: {
      title: "The demo account", summary: "A company with invented data to show prospects; no message ever leaves it.", keywords: "demo trial show prospects visitor link sample data",
      body: `
It is created in [[platform.nav.companies]], with invented customers, chats and cards.

## What makes it safe
- No message or email leaves it.
- No real number can be linked and no campaign launched.
- It isn't counted among subscribers.

## The visitor link
Off at first. When on, anyone with the link is signed in for 8 hours without a password, and the account returns to its original data every day.

> Don't enter real data in it. Everyone with the link can see it.
`,
    },
  },
  {
    slug: "platform-team", category: "platform", platform: true, pages: ["/platform/staff", "/platform/security", "/platform/audit", "/platform/reports"], related: ["platform-house", "platform-backups"],
    ar: {
      title: "فريق المنصة والأمان", summary: "أضف موظفاً للمنصة، وفعّل التحقق بخطوتين، وراجع السجل.", keywords: "تحقق بخطوتين 2fa authenticator رمز طوارئ موظف المنصة صلاحيات سجل المنصة",
      body: `
## إضافة عضو
من [[platform.nav.staff]] اضغط [[platform.staff.invite]] واختر صلاحياته، مثل عرض الشركات أو الدخول إليها. ويمكن لموظف في CRM المنصة أن يدخل اللوحة بحسابه نفسه، ويُفعَّل ذلك من صفحته هناك.

## التحقق بخطوتين
1. افتح [[platform.nav.security]] واكتب كلمة مرورك.
2. اضغط [[platform.security.turnOn]] وامسح الرمز بتطبيق مصادقة.
3. اكتب الرقم الظاهر واضغط [[platform.security.confirm]].
4. احفظ [[platform.security.backupTitle]] في مكان آمن. تظهر مرة واحدة.

! إذا ضاع هاتفك، فادخل برمز من رموز الطوارئ. دون الهاتف والرموز معاً لا تستطيع الدخول بنفسك.

## الرمز مرفوض
تأكد أن وقت الهاتف مضبوط تلقائياً.

## السجل
[[platform.nav.audit]] يعرض كل ما فعله الفريق، ومنه كل دخول إلى شركة.
`,
    },
    en: {
      title: "The platform team and security", summary: "Add a team member, turn on two-step sign-in and review the log.", keywords: "two step 2fa authenticator backup codes platform staff permissions log",
      body: `
## Adding a member
In [[platform.nav.staff]] choose [[platform.staff.invite]] and pick permissions, such as viewing or entering companies. An employee of the platform CRM can also use the console with the same account; turn that on from their page there.

## Two-step sign-in
1. Open [[platform.nav.security]] and enter your password.
2. Choose [[platform.security.turnOn]] and scan the code with an authenticator app.
3. Enter the number shown and choose [[platform.security.confirm]].
4. Keep the [[platform.security.backupTitle]] somewhere safe. They are shown once.

! If you lose your phone, sign in with a backup code. Without both the phone and the codes you can't get in by yourself.

## The code is refused
Check that the phone's clock is set automatically.

## The log
[[platform.nav.audit]] shows everything the team did, including each time a company was entered.
`,
    },
  },
  {
    slug: "platform-backups", category: "platform", platform: true, pages: ["/platform/settings"], related: ["platform-team"],
    ar: {
      title: "إعدادات المنصة والنسخ الاحتياطي", summary: "اربط Google Drive، واحفظ مفتاح الاسترجاع، وراجع باقي الإعدادات.", keywords: "نسخ احتياطي باك اب backup drive جوجل درايف مفتاح الاسترجاع اعلان بريد المنصة سياسة الخصوصية",
      body: `
## النسخ إلى Google Drive
من [[platform.config.title]] › [[platform.config.tab_integrations]]:
1. أدخل مفاتيح Google. الخطوات مكتوبة في الصفحة.
2. اضغط [[platform.drive.connect]] ووافق على صلاحية الملفات.
3. اضغط [[platform.drive.k_show]] واحفظه خارج البرنامج.
4. فعّل [[platform.drive.b_on]]، ثم [[platform.drive.b_now]] لتتأكد.

! النسخ مشفرة. دون مفتاح الاسترجاع لا يمكن فتحها، ولا يستطيع أحد استخراجه لك.

إذا فشلت النسخة أو تأخرت، يصلك بريد مرة في اليوم.

## الأقسام الأخرى
- [[platform.config.tab_general]]: الاسم والشعار وبيانات الدعم. تظهر في صفحة الدخول ومركز المساعدة.
- [[platform.config.tab_billing]]: متى يظهر تنبيه التجديد، ومدة المهلة.
- [[platform.config.tab_announcement]]: شريط لكل الشركات، مثل موعد صيانة.
- [[platform.config.tab_mail]]: البريد الذي تخرج منه الدعوات.
- [[platform.config.tab_legal]].
`,
    },
    en: {
      title: "Platform settings and backups", summary: "Link Google Drive, keep the recovery key, and see the other settings.", keywords: "backup google drive recovery key announcement platform mail privacy policy",
      body: `
## Backups to Google Drive
In [[platform.config.title]] › [[platform.config.tab_integrations]]:
1. Enter the Google keys. The steps are on the page.
2. Choose [[platform.drive.connect]] and allow access to files.
3. Choose [[platform.drive.k_show]] and keep it outside the program.
4. Turn on [[platform.drive.b_on]], then [[platform.drive.b_now]] to be sure.

! Backups are encrypted. Without the recovery key they can't be opened, and nobody can recover it for you.

If a backup fails or is late, you get an email once a day.

## The other sections
- [[platform.config.tab_general]]: name, logo and support contacts. They show on the sign-in page and in the help center.
- [[platform.config.tab_billing]]: when the renewal notice shows, and the grace period.
- [[platform.config.tab_announcement]]: a bar for all companies, such as a maintenance time.
- [[platform.config.tab_mail]]: the mailbox invitations go from.
- [[platform.config.tab_legal]].
`,
    },
  },
];
