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

طلبات الاشتراك من صفحة البيع dtcrm.cloud تصل إليها أيضاً: عميل محتمل ببطاقة وملاحظة فيها ما كتبه، وتنبيه لمديريها. من يكتب مرتين تبقى له بطاقة واحدة. افتحها مرة واحدة على الأقل قبل نشر الصفحة، وإلا لن يجد الطلب مكاناً يصل إليه.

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

Subscription requests from the sales page dtcrm.cloud arrive here too: a prospect with a card, a note of what they wrote, and an alert to its managers. Someone who writes twice keeps one card. Open it at least once before sharing the page, or a request has nowhere to go.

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
1. من [[platform.nav.companies]] افتح مربع [[platform.demo.title]] أعلى الصفحة.
2. فعّل [[platform.demo.linkTitle]].
3. اضغط [[platform.demo.share]] لترسله على واتساب، أو [[platform.demo.copy]].

من يفتح الرابط يدخل مدة 8 ساعات دون كلمة مرور. ولإبطال رابط أرسلته اضغط [[platform.demo.renew]].

## تغيير الاسم والبيانات
- **الأسماء:** من [[platform.demo.customize]] تغيّر اسم الشركة والمدير والموظفين، وتبقى بعد إعادة الضبط.
- **العملاء والبطاقات والقوالب:** اضغط [[platform.demo.enter]] وعدّلها من الداخل. وأوقف خيار إعادة الضبط اليومية أولاً لتبقى تعديلاتك.

الزر [[platform.demo.reset]] يعيد البيانات الأصلية دائماً ويمسح ما عدّلته داخل الحساب.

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
1. In [[platform.nav.companies]] find the [[platform.demo.title]] box at the top.
2. Turn on [[platform.demo.linkTitle]].
3. Choose [[platform.demo.share]] to send it on WhatsApp, or [[platform.demo.copy]].

Whoever opens it is signed in for 8 hours without a password. To cancel a link you sent, choose [[platform.demo.renew]].

## Changing the name and data
- **Names:** under [[platform.demo.customize]] change the company, manager and employees; they stay after a reset.
- **Customers, cards and templates:** choose [[platform.demo.enter]] and edit them inside. Turn the daily reset off first so your changes stay.

[[platform.demo.reset]] always brings the original data back and wipes what you edited inside the account.

> Don't enter real data in it. Everyone with the link can see it.
`,
    },
  },
  {
    slug: "platform-team", category: "platform", platform: true, pages: ["/platform/staff", "/platform/security", "/platform/audit", "/platform/reports", "/platform/privacy"], related: ["platform-house", "platform-backups"],
    ar: {
      title: "المستخدمون وفريق المنصة والأمان", summary: "أدر كل المستخدمين، وأضف موظفاً إلى أكثر من شركة، وفعّل التحقق بخطوتين.", keywords: "كل المستخدمين موظف في شركتين اكثر من شركة كلمة مرور تحقق بخطوتين 2fa authenticator رمز طوارئ موظف المنصة صلاحيات سجل المنصة",
      body: `
## المستخدمون
[[platform.nav.staff]] تعرض كل من يستطيع الدخول: فريق المنصة وموظفي الشركات. ابحث أو صفِّ حسب الشركة والدور والحالة، ثم اضغط على الشخص لتعدّل بياناته، أو تعيّن كلمة مروره، أو ترسل له رابطاً، أو تخرجه من أجهزته.

## إضافة مستخدم
اضغط [[platform.staff.add]]. اختر شركة أو أكثر، ولكل شركة دور وصلاحيات. ولعضو في فريق المنصة افتح [[platform.staff.platformAccess]].

## موظف في أكثر من شركة
1. افتح صفحته واضغط [[platform.staff.assign]].
2. اختر الشركة ودوره وصلاحياته فيها.
3. يدخل بالبريد نفسه، ويتنقل بين شركاته من اسم الشركة أعلى الصفحة.

كل شركة ترى بياناتها فقط، وصلاحياته في واحدة لا تنتقل إلى الأخرى. ولا يستطيع مدير أي شركة منها تغيير بريده أو كلمة مروره، لأنهما يفتحان الشركات الأخرى أيضاً.

لإخراجه من شركة، افتحها من صفحته، وانقل عمله إلى زميل، ثم [[platform.staff.removeFrom]].

## التحقق بخطوتين
1. افتح [[platform.nav.security]] واكتب كلمة مرورك.
2. اضغط [[platform.security.turnOn]] وامسح الرمز بتطبيق مصادقة.
3. اكتب الرقم الظاهر واضغط [[platform.security.confirm]].
4. احفظ [[platform.security.backupTitle]] في مكان آمن. تظهر مرة واحدة.

! إذا ضاع هاتفك، فادخل برمز من رموز الطوارئ. دون الهاتف والرموز معاً لا تستطيع الدخول بنفسك.

## الرمز مرفوض
تأكد أن وقت الهاتف مضبوط تلقائياً.

## الخصوصية
[[platform.nav.privacy]] يعرض نتيجة الفحص اليومي على بيانات كل الشركات، ومن يقرأ محادثات غيره في كل شركة. إذا وجد الفحص خلافاً يصلك بريد فوراً.

## السجل
[[platform.nav.audit]] يعرض كل ما فعله الفريق، ومنه كل دخول إلى شركة.
`,
    },
    en: {
      title: "Users, the platform team and security", summary: "Manage every user, put someone in more than one company, and turn on two-step sign-in.", keywords: "all users employee two companies password two step 2fa authenticator backup codes platform staff permissions log",
      body: `
## Users
[[platform.nav.staff]] lists everyone who can sign in: the platform team and companies' employees. Search, or filter by company, role and state, then open a person to change their details, set a password, send a link or sign them out.

## Adding a user
Choose [[platform.staff.add]]. Pick one or more companies, each with its role and permissions. For someone on the platform team open [[platform.staff.platformAccess]].

## Someone in more than one company
1. Open their page and choose [[platform.staff.assign]].
2. Choose the company, and their role and permissions there.
3. They sign in with the same email and move between companies from the company name at the top of the page.

Each company sees its own data only, and permissions in one never carry to another. No single company's admin can change their email or password, because those open the other companies too.

To take them out of a company, open it from their page, hand their work to a colleague, then choose [[platform.staff.removeFrom]].

## Two-step sign-in
1. Open [[platform.nav.security]] and enter your password.
2. Choose [[platform.security.turnOn]] and scan the code with an authenticator app.
3. Enter the number shown and choose [[platform.security.confirm]].
4. Keep the [[platform.security.backupTitle]] somewhere safe. They are shown once.

! If you lose your phone, sign in with a backup code. Without both the phone and the codes you can't get in by yourself.

## The code is refused
Check that the phone's clock is set automatically.

## Privacy
[[platform.nav.privacy]] shows the result of the daily check over every company's data, and who reads other people's chats in each company. If the check finds a difference you get an email at once.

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
  {
    slug: "platform-meta", category: "platform", platform: true, related: ["platform-backups", "meta"],
    ar: {
      title: "إعداد تطبيق Meta للمنصة", summary: "اربط التطبيق، وتحقق من العنوان، وأنشئ إعداد دخول لكل وحدة.", keywords: "meta ميتا فيسبوك انستغرام ماسنجر webhook verify token configuration id تحقق فشل ويب هوك",
      body: `
كل شيء من [[platform.config.title]] في تبويب Meta. يراه مدير المنصة فقط.

## استقبال الأحداث
1. احفظ App ID وApp Secret. يظهر بعدها رمز التحقق.
2. اضغط [[platform.meta.w_test]] وتأكد أن النتيجة «جاهز».
3. لماسنجر اضغط [[platform.meta.w_register]]. يُرسل العنوان والرمز إلى Meta دون نسخ.
4. لإنستغرام وواتساب Meta الرسمي: انسخ العنوان والرمز إلى لوحة Meta واضغط Verify and save، ثم اشترك في الحقول المكتوبة تحت كل قناة.

إذا رفضت Meta، فاضغط الاختبار مرة أخرى وانظر [[platform.meta.w_checks]]: يظهر وقت كل محاولة وسبب رفضها. إذا لم تظهر أي محاولة، فطلب Meta لم يصل إلى الخادم.

## إعدادات الدخول
تحت كل وحدة اضغط [[platform.meta.c_how]]. أنشئ الإعداد في Facebook Login for Business بهذه القيم، ثم ضع رقمه في خانة Configuration ID واحفظ.

! لا ترسل App Secret في أي محادثة. يُكتب في هذه الصفحة فقط.
`,
    },
    en: {
      title: "Setting up the platform's Meta app", summary: "Connect the app, check the address, and create a login configuration for each module.", keywords: "meta facebook instagram messenger webhook verify token configuration id verification failed",
      body: `
Everything is in [[platform.config.title]], in the Meta tab. Only the platform admin sees it.

## Receiving events
1. Save the App ID and App Secret. The verify token then appears.
2. Choose [[platform.meta.w_test]] and make sure it says "Ready".
3. For Messenger choose [[platform.meta.w_register]]. The address and token go to Meta without copying.
4. For Instagram and official WhatsApp from Meta: copy the address and token into Meta's dashboard, press Verify and save, then subscribe to the fields written under each channel.

If Meta refuses, run the test again and look at [[platform.meta.w_checks]]: each attempt shows its time and why it was refused. If no attempt shows, Meta's request never reached the server.

## Login configurations
Under each module open [[platform.meta.c_how]]. Create the configuration in Facebook Login for Business with those values, then put its number in the Configuration ID box and save.

! Never send the App Secret in a chat. It is typed on this page only.
`,
    },
  },
  {
    slug: "platform-seo", category: "platform", platform: true, related: ["platform-companies"],
    ar: {
      title: "الظهور في Google وصورة المشاركة", summary: "ما الذي يظهر من المنصة في محركات البحث، وكيف تغيّر نصه وصورته وتربط Search Console.", keywords: "seo سيو جوجل google بحث ظهور عنوان وصف صورة الرابط واتساب ايقونة favicon sitemap خريطة الموقع search console bing",
      body: `
## ما يظهر وما لا يظهر
تظهر صفحة البيع dtcrm.cloud وصفحة الدخول ومركز المساعدة ومرجع API والصفحات القانونية، بالعربية والإنجليزية. ولا تظهر أبداً صفحات الشركات أو بياناتها أو نماذجها أو مستنداتها.

## النص والصورة
من [[platform.nav.mail]] › [[platform.config.tab_seo]] اكتب العنوان والوصف، وترى معاينتهما مباشرة. صورة المشاركة وأيقونة المتصفح تُصنعان من الشعار المحفوظ في [[platform.config.tab_general]].

## ربط Google Search Console
1. أضف الموقع في Search Console واختر التحقق بعلامة HTML.
2. الصق العلامة في [[platform.config.se_google]] واحفظ.
3. اضغط تحقق في Search Console، ثم أضف رابط [[platform.config.se_map]].

> الظهور ليس فورياً. قد يحتاج Google أياماً أو أسابيع حتى يفهرس الصفحات، ولا أحد يضمن ترتيباً معيناً.

## الأسعار في صفحة البيع
تُقرأ من [[platform.nav.plans]] مباشرة. الباقة التي لا سعر لها يُطلب سعرها بالنموذج، ومتى حفظت السعر ظهر في الصفحة.

## مساعدات الذكاء الاصطناعي
ChatGPT وClaude وGemini وPerplexity وغيرها مسموح لها بقراءة الصفحات العامة. وملف /llms.txt يعطيها النص نفسه مختصراً، ولا يعتمد عليه Google. عندما يتغير نص صفحة عامة يُبلَّغ Bing خلال يوم.

## الصورة القديمة ما زالت تظهر في واتساب
يحتفظ واتساب بالمعاينة السابقة مدة. تتحدث وحدها لاحقاً.
`,
    },
    en: {
      title: "Google and the share picture", summary: "What search engines show of the platform, how to change its words and picture, and connecting Search Console.", keywords: "seo google search visibility title description share picture whatsapp icon favicon sitemap search console bing",
      body: `
## What shows and what doesn't
The sales page dtcrm.cloud, the sign-in page, help center, API reference and legal pages show, in Arabic and English. Companies' pages, data, forms and documents never do.

## Words and picture
In [[platform.nav.mail]] › [[platform.config.tab_seo]] write the title and description and see them at once. The share picture and browser icon are made from the logo saved in [[platform.config.tab_general]].

## Connecting Google Search Console
1. Add the site in Search Console and choose to verify with an HTML tag.
2. Paste the tag in [[platform.config.se_google]] and save.
3. Choose Verify in Search Console, then add the [[platform.config.se_map]] link.

> It isn't instant. Google may need days or weeks to index the pages, and nobody can promise a position.

## Prices on the sales page
They are read from [[platform.nav.plans]]. A package without a price is asked about through the form, and the price shows as soon as you save it.

## AI assistants
ChatGPT, Claude, Gemini, Perplexity and others may read the public pages. The file /llms.txt gives them the same text in short; Google does not rely on it. When the words of a public page change, Bing is told within a day.

## WhatsApp still shows the old picture
WhatsApp keeps a preview for a while. It updates by itself later.
`,
    },
  },
  {
    slug: "platform-api", category: "platform", platform: true, pages: ["/platform/api", "/platform/api/docs"], related: ["platform-companies", "platform-team"],
    ar: {
      title: "ربط المنصة ببرامج أخرى (API)", summary: "أنشئ مفتاحاً تدير به الشركات والاشتراكات والمستخدمين والإعدادات من برنامج آخر، واستقبل أحداث المنصة.", keywords: "api ربط المنصة مفتاح n8n make zapier postman openapi webhook ويب هوك أتمتة الاشتراكات برنامج محاسبة تجديد إنشاء شركة تلقائيا",
      body: `
## ماذا يستطيع
كل ما تديره من لوحة المنصة تقريباً: إنشاء الشركات وتجديدها وإيقافها وحذفها، والباقات والمزايا، والمستخدمون وصلاحياتهم، وإعدادات المنصة والشركات، والتقارير والسجل والنسخ الاحتياطي.

## إنشاء مفتاح
1. افتح [[platform.nav.api]] واضغط [[integrations.api_new]].
2. سمّه باسم البرنامج الذي سيستخدمه، واختر متى ينتهي.
3. اكتب عنوان الخادم في [[platform.api.ips]] إن كان ثابتاً.
4. اختر أقل صلاحيات تكفي، ثم [[integrations.api_create]].
5. انسخ المفتاح فوراً. لا يظهر مرة أخرى.

! المفتاح يعمل باسمك. لا ترسله في محادثة أو بريد، وألغه فور الشك فيه.

## ربط n8n أو Make أو Postman
اضغط [[platform.api.openapi]] واستورد الملف في البرنامج، فتظهر كل الأوامر جاهزة. والتفاصيل مع الأمثلة في [[platform.api.docs]].

## عملاء شركة ومحادثاتها
واجهة المنصة لا تعرضها. إذا احتجتها، تنشئ لك مفتاحاً داخل الشركة، تستخدمه مع [واجهة الشركة](/developers). يظهر المفتاح لمدير الشركة في إعداداته، ويُسجَّل إنشاؤه.

## الأحداث الصادرة
أضف رابطاً في [[platform.api.events]] واختر الأحداث، مثل شركة جديدة أو توقف اشتراك أو انفصال رقم. احفظ مفتاح التوقيع لتتحقق أن الطلب منا.

## ما لا يفعله أي مفتاح
لا ينشئ مفاتيح للمنصة، ولا يغيّر حسابات فريق المنصة، ولا يمس البريد وGoogle Drive ومفتاح الاسترداد. هذه من لوحة المنصة فقط.

## المفتاح مرفوض
راجع [[platform.api.log]]: يظهر فيه سبب الرفض. ويتوقف المفتاح أيضاً إذا انتهت مدته، أو لم يعد من أنشأه مدير منصة.
`,
    },
    en: {
      title: "Connecting the platform to other programs (API)", summary: "Make a key that manages companies, subscriptions, users and settings from another program, and receive platform events.", keywords: "api connect platform key n8n make zapier postman openapi webhook automate subscriptions accounting renew create company automatically",
      body: `
## What it can do
Almost everything you manage in the console: create, renew, stop and delete companies; packages and features; users and their permissions; platform and company settings; reports, the log and backups.

## Making a key
1. Open [[platform.nav.api]] and choose [[integrations.api_new]].
2. Name it after the program that will use it, and choose when it ends.
3. If that server has a fixed address, enter it in [[platform.api.ips]].
4. Choose the fewest permissions that do the job, then [[integrations.api_create]].
5. Copy the key right away. It is not shown again.

! The key acts in your name. Don't send it in a chat or an email, and revoke it as soon as you doubt it.

## n8n, Make or Postman
Choose [[platform.api.openapi]] and import the file into the program: every command appears ready to use. Details and examples are in the [[platform.api.docs]].

## A company's customers and chats
The platform API does not show them. If you need them, it can create a key inside the company, which you use with the [company API](/developers). The company's admin sees that key in their settings, and creating it is logged.

## Outgoing events
Add an address under [[platform.api.events]] and choose events, such as a new company, a suspended subscription or a disconnected number. Keep the signing secret to check that a request came from us.

## What no key can do
Make platform keys, change platform team accounts, or touch mail, Google Drive or the recovery key. Those stay in the console.

## The key is refused
Look at the [[platform.api.log]]: it shows the reason. A key also stops when its time ends, or when whoever made it is no longer a platform admin.
`,
    },
  },
];
