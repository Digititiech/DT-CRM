import type { Article } from "../types";

export const START: Article[] = [
  {
    slug: "first-day", category: "start", features: ["company"], pages: ["/"], related: ["link-number", "employees", "import-customers", "who-sees-what"],
    ar: {
      title: "ابدأ مع DT-CRM: أول يوم", summary: "ست خطوات تجهّز حساب شركتك من الصفر.", keywords: "بداية تجهيز اعداد حساب جديد اول مرة خطوات ابدا شرح البرنامج تهيئة",
      body: `
هذه الخطوات لمدير الشركة. تظهر أيضاً في [[nav.home]] ضمن «جهّز حساب شركتك»، وتختفي الخطوة عندما تكتمل.

## الخطوات
1. **أكمل بيانات الشركة:** من [[nav.settings]] › [[settings.menu.general]]. تظهر على الفواتير والنماذج والقوالب.
2. **حدّد الدوام والعملة:** من [[settings.menu.region]]. الرسائل التلقائية تلتزم بهذه الساعات.
3. **اربط رقم واتساب:** من [[settings.menu.numbers]]. الشرح في [ربط رقم واتساب](help:link-number).
4. **أضف الموظفين:** من [[settings.menu.users]]. لكل موظف حسابه وصلاحياته وأرقامه.
5. **استورد العملاء:** من ملف CSV بالقالب الجاهز. الشرح في [استيراد العملاء](help:import-customers).
6. **اكتب أول قالب رسالة:** رد جاهز يوفر وقت الفريق.

## الصفحات الرئيسية
- [[nav.inbox]]: محادثات واتساب لكل الأرقام.
- [[nav.work]]: البطاقات، وهي الطلبات والشكاوى، على لوحة بمراحل.
- [[nav.contacts]]: ملف كل عميل وتاريخه.
- [[nav.tasks]]: ما على الموظف إنجازه ومتى.
- [[nav.finance]]: عروض الأسعار والفواتير والدفعات والمصروفات.
- [[nav.campaigns]] و[[nav.reports]]: لمدير الشركة.

> بعض الصفحات قد لا تظهر لك. السبب أن صلاحياتك أو باقة الشركة لا تشملها.
`,
    },
    en: {
      title: "Start with DT-CRM: your first day", summary: "Six steps that set up your company's account from zero.", keywords: "begin setup new account first time steps onboarding guide overview",
      body: `
These steps are for the company admin. They also appear on [[nav.home]], and each one goes away once it is done.

## The steps
1. **Complete the company details:** in [[nav.settings]] › [[settings.menu.general]]. They appear on invoices, forms and templates.
2. **Set hours and currency:** in [[settings.menu.region]]. Automatic messages keep to these hours.
3. **Link a WhatsApp number:** in [[settings.menu.numbers]]. See [Link a WhatsApp number](help:link-number).
4. **Add your employees:** in [[settings.menu.users]]. Each has their own account, permissions and numbers.
5. **Import your customers:** from a CSV file made with the template. See [Import customers](help:import-customers).
6. **Write your first message template:** a ready reply that saves the team time.

## The main pages
- [[nav.inbox]]: WhatsApp chats of all numbers.
- [[nav.work]]: cards, which are requests and complaints, on a board with stages.
- [[nav.contacts]]: every customer's file and history.
- [[nav.tasks]]: what each employee has to do, and when.
- [[nav.finance]]: quotes, invoices, payments and expenses.
- [[nav.campaigns]] and [[nav.reports]]: for the company admin.

> Some pages may not show for you, because your permissions or the company's package don't include them.
`,
    },
  },
  {
    slug: "sign-in", category: "start", related: ["install-app", "employees"],
    ar: {
      title: "تسجيل الدخول وكلمة المرور", summary: "أول دخول من الدعوة، واستعادة كلمة المرور، وتغيير اللغة.", keywords: "دخول لوجن login نسيت الباسورد باسورد كلمة السر دعوة رابط منتهي لغة انجليزي عربي ما يدخل لا يفتح تبديل الشركة اكثر من شركة شركتين",
      body: `
## أول دخول
1. يصلك بريد فيه رابط الدعوة. افتحه واختر كلمة مرور من 10 أحرف على الأقل.
2. ادخل من صفحة [[login.title]] ببريدك وكلمة المرور.

إذا أعطاك المدير كلمة مرور مباشرة، فادخل بها دون دعوة.

## نسيت كلمة المرور
1. في صفحة الدخول اضغط [[login.forgot]].
2. اكتب بريدك واضغط [[password.send]].
3. افتح الرابط الذي يصلك واختر كلمة جديدة. راجع البريد غير المرغوب إذا لم تجده.

يستطيع مدير الشركة أيضاً أن يضع لك كلمة مرور جديدة من صفحتك في [[settings.menu.users]].

## الرابط لا يعمل
الرابط يُستخدم مرة واحدة وله مدة. اضغط [[password.askNew]].

## تغيير اللغة
على الكمبيوتر من اسمك أعلى الصفحة. على الهاتف من [[nav.more]].

## أعمل في أكثر من شركة
تدخل ببريد واحد. اضغط اسم الشركة أعلى الصفحة واختر الأخرى. ما تراه وتكتبه يخص الشركة المفتوحة فقط، وتنبيهات الهاتف تصلك من كل شركاتك وعليها اسم الشركة.

## «الخدمة موقوفة»
تعني أن حساب الشركة نفسها متوقف، لا حسابك. راجع [حالة الاشتراك](help:subscription).
`,
    },
    en: {
      title: "Signing in and passwords", summary: "First sign-in from the invitation, password recovery and changing the language.", keywords: "login log in forgot password reset invitation link expired language arabic english cannot sign in switch company several companies",
      body: `
## First sign-in
1. You receive an email with an invitation link. Open it and choose a password of at least 10 characters.
2. On the [[login.title]] page enter your email and password.

If your admin gave you a password directly, sign in with it; no invitation is needed.

## Forgot your password
1. On the sign-in page choose [[login.forgot]].
2. Enter your email and choose [[password.send]].
3. Open the link you receive and choose a new password. Check the spam folder if it isn't there.

Your company admin can also set a new password from your page in [[settings.menu.users]].

## The link doesn't work
A link works once and for a limited time. Choose [[password.askNew]].

## Changing the language
On a computer, from your name at the top of the page. On a phone, from [[nav.more]].

## I work in more than one company
You sign in with one email. Choose the company name at the top of the page and pick the other. What you see and write belongs to the open company only, and phone alerts from all your companies carry the company's name.

## "Service paused"
This means the company's account is stopped, not yours. See [Subscription status](help:subscription).
`,
    },
  },
  {
    slug: "install-app", category: "start", pages: ["/notifications"], related: ["sign-in", "inbox"],
    ar: {
      title: "التطبيق على الهاتف والإشعارات", summary: "أضف البرنامج إلى شاشة هاتفك، وفعّل التنبيهات.", keywords: "تطبيق جوال موبايل ايفون اندرويد تنزيل تحميل اشعارات تنبيهات ما توصلني الاشعارات شاشة رئيسية app",
      body: `
يعمل البرنامج من متصفح الهاتف، ويمكن إضافته كتطبيق دون متجر.

## آيفون
1. افتح الموقع في Safari.
2. اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».
3. افتح التطبيق من الشاشة الرئيسية وسجّل الدخول.

! على الآيفون لا تعمل الإشعارات إلا من التطبيق المضاف إلى الشاشة الرئيسية.

## أندرويد
1. افتح الموقع في Chrome.
2. من قائمة النقاط الثلاث اختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».

## تفعيل الإشعارات
1. افتح [[nav.notifications]].
2. في [[notifications.push.title]] اضغط [[notifications.push.turnOn]] ووافق عندما يسألك الهاتف.
3. اختر ما يصلك: كل الإشعارات، أو المهمة فقط، أو لا شيء.

كل جهاز يُفعَّل وحده. فعّلها على هاتفك وعلى الكمبيوتر إذا أردت الاثنين.

## لا تصلني الإشعارات
- إذا ظهر أن المتصفح يمنعها، فاسمح بها من إعدادات المتصفح أو الهاتف لهذا الموقع.
- تأكد أن اختيارك ليس [[notifications.push.pref_off]].
- على الآيفون تأكد أنك تفتح التطبيق من الشاشة الرئيسية، لا من Safari.
`,
    },
    en: {
      title: "The phone app and notifications", summary: "Put the program on your phone's home screen and turn on alerts.", keywords: "app mobile iphone android install download push notification alerts not arriving home screen",
      body: `
The program works in the phone's browser and can be added as an app, without a store.

## iPhone
1. Open the site in Safari.
2. Tap Share, then Add to Home Screen.
3. Open the app from the home screen and sign in.

! On iPhone, notifications work only from the app added to the home screen.

## Android
1. Open the site in Chrome.
2. From the three-dot menu choose Add to Home screen or Install app.

## Turning notifications on
1. Open [[nav.notifications]].
2. Under [[notifications.push.title]] choose [[notifications.push.turnOn]] and agree when the phone asks.
3. Choose what you receive: everything, important only, or nothing.

Each device is turned on separately. Do it on your phone and your computer if you want both.

## Notifications don't arrive
- If it says the browser blocks them, allow them for this site in the browser's or phone's settings.
- Check that your choice isn't [[notifications.push.pref_off]].
- On iPhone, make sure you open the app from the home screen, not from Safari.
`,
    },
  },
  {
    slug: "who-sees-what", category: "start", features: ["assignment"], related: ["employees", "missing-customer", "share-and-transfer"],
    ar: {
      title: "من يرى ماذا؟", summary: "كيف يحدد النظام العملاء والمحادثات التي تظهر لكل موظف.", keywords: "خصوصية رؤية مسؤول متابع ما اشوف العميل يشوف محادثات غيره صلاحية موظف مدير",
      body: `
لكل عميل مسؤول واحد، ويمكن أن يكون له متابعون. على هذا تُبنى الرؤية كلها.

## العملاء والبطاقات
- **الموظف** يرى العملاء الذين هو مسؤول عنهم أو يتابعهم، وكل بطاقاتهم.
- **مدير الشركة** يرى الجميع.
- خيار «يرى كل العملاء» في صلاحيات الموظف يفتح له كل العملاء. يناسب المحاسب مثلاً.

## المحادثات
المسؤول عن العميل يرى محادثته كاملة، من كل الأرقام ومن كل من رد عليه قبله. ويرسل من أرقامه هو فقط.

المتابع يرى ملف العميل، ولا يرى محادثاته. وخدمة العملاء يمكن أن تُعطى صلاحية كل محادثات أرقامها والرد عليها. إذا كتب عميل على رقم تعمل عليه، ترى محادثته كاملة حتى لو كان مسؤوله موظفاً آخر.

المحادثات القديمة المستوردة ومحادثات الأرقام المحذوفة يقرؤها مسؤول العميل والمدراء فقط. ولمراجعة من يقرأ ماذا في شركتك، انظر عمود «[[settings.team.cols.sees]]» في صفحة الموظفين.

## المسؤول والبطاقات يتحركان معاً
إسناد بطاقة إلى موظف يجعله مسؤول العميل. وتغيير مسؤول العميل ينقل بطاقاته المفتوحة.

## العميل الجديد
من يكتب لأول مرة على رقم مبيعات يصبح عميلاً لصاحب الرقم. ومن يكتب على رقم خدمة العملاء يذهب إلى المسؤول الافتراضي، وتحدده من [[settings.menu.customers]].

> عميل بلا مسؤول يراه المدراء فقط. وزّعهم من تبويب [[contacts.views.unowned]] في صفحة [[nav.contacts]].
`,
    },
    en: {
      title: "Who sees what?", summary: "How the program decides which customers and chats each employee sees.", keywords: "privacy visibility owner follower permissions employee cannot see customer other people's chats",
      body: `
Every customer has one owner, and may have followers. Everything people see follows from that.

## Customers and cards
- **An employee** sees the customers they own or follow, and all of those customers' cards.
- **A company admin** sees everyone.
- The permission to see all customers opens every customer to an employee. It suits an accountant, for example.

## Chats
The customer's owner sees the whole chat, on every number and with everyone who answered before them. They send only from their own numbers.

A follower sees the customer's file, not the chats. Customer service can be given all chats on their numbers, and reply. When a customer writes to a number they work on, they see the whole chat, even if another employee owns the customer.

Old imported chats, and chats of deleted numbers, are read only by the customer's owner and the admins. To check who reads what in your company, see the "[[settings.team.cols.sees]]" column on the employees page.

## Owner and cards move together
Assigning a card to an employee makes them the customer's owner. Changing a customer's owner moves their open cards.

## A new customer
Someone writing for the first time to a sales number becomes a customer of that number's owner. Someone writing to the service number goes to the default owner, set in [[settings.menu.customers]].

> Only admins see a customer without an owner. Hand them out from the [[contacts.views.unowned]] tab on the [[nav.contacts]] page.
`,
    },
  },
];
