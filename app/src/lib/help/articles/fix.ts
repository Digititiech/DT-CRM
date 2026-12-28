import type { Article } from "../types";

export const FIX: Article[] = [
  {
    slug: "message-not-sent", category: "fix", related: ["number-disconnected", "files-and-scheduling", "avoid-ban"],
    ar: {
      title: "الرسالة لم تُرسل أو تأخرت", summary: "اعرف السبب من علامة الرسالة، وماذا تفعل.", keywords: "فشل الارسال لم تصل معلقة تاخير رسالة ساعة علامة حمراء ما وصلت",
      body: `
## الرسالة عليها علامة فشل
1. افتح [[settings.menu.numbers]] وتأكد أن الرقم [[settings.statuses.connected]].
2. تأكد أن رقم العميل صحيح ومعه رمز الدولة، وأنه مسجل في واتساب.
3. أعد إرسالها.

## الرسالة تنتظر
- عليها علامة [[inbox.scheduled]]: لها موعد لم يحن.
- رسالة آلية: تنتظر دورها أو بداية الدوام. راجع [ساعات العمل](help:company-settings).

## رسالة آلية لم تصل أبداً
- العميل فعّل عدم الإزعاج، أو كتب كلمة الإيقاف.
- وصل العميل إلى الحد اليومي لرسائل الأتمتة المتقدمة.
- القاعدة موقوفة أو شروطها لم تتحقق. راجع [الأتمتة لم تعمل](help:automation-not-working).

## لم يرد العميل
العلامتان تعنيان أن الرسالة وصلت هاتفه. علامة واحدة تعني أن هاتفه مغلق أو أنه حظر رقمك.
`,
    },
    en: {
      title: "A message wasn't sent, or is late", summary: "Read the reason from the message's mark, and what to do.", keywords: "failed to send not delivered pending delayed message error",
      body: `
## The message shows a failure
1. Open [[settings.menu.numbers]] and check the number is [[settings.statuses.connected]].
2. Check the customer's number is right, has its country code and is on WhatsApp.
3. Send it again.

## The message is waiting
- It is marked [[inbox.scheduled]]: its time hasn't come.
- It is automatic: it waits for its turn or for opening time. See [working hours](help:company-settings).

## An automatic message never arrived
- The customer has do not disturb on, or wrote a stop word.
- The customer reached the daily limit of advanced automation messages.
- The rule is off or its conditions weren't met. See [Automation didn't run](help:automation-not-working).

## The customer doesn't reply
Two ticks mean it reached their phone. One tick means the phone is off or they blocked your number.
`,
    },
  },
  {
    slug: "missing-customer", category: "fix", related: ["who-sees-what", "employees", "cards"],
    ar: {
      title: "لا أرى عميلاً أو محادثة أو صفحة", summary: "الأسباب المعتادة، بالترتيب.", keywords: "اختفى العميل مو موجود ما يظهر المحادثات اختفت صفحة ناقصة لا اجد غير موجود",
      body: `
## عميل لا يظهر
1. امسح التصفية وابحث برقم الهاتف.
2. ابحث في تبويب [[contacts.views.archived]].
3. قد يكون مسؤوله موظفاً آخر. اسأل المدير.
4. قد يكون دُمج أو حُذف. المدير يعرف ذلك من [سجل التدقيق](help:audit-log).

## أرى العميل ولا أرى محادثته
أنت متابع لا مسؤول، أو أن المحادثة على رقم لا تعمل عليه. القاعدة في [من يرى ماذا](help:who-sees-what).

## بطاقة لا تظهر
غيّر تصفية الحالة إلى الكل، ثم جرّب [[work.board.archivedOnly]].

## صفحة أو زر لا يظهر
صلاحياتك لا تشمله، أو أن باقة الشركة لا تتضمن الميزة. اطلب من مدير الشركة مراجعة [[settings.permissions]].
`,
    },
    en: {
      title: "I can't see a customer, chat or page", summary: "The usual reasons, in order.", keywords: "missing customer disappeared chat not showing page missing cannot find",
      body: `
## A customer doesn't show
1. Clear the filters and search by phone number.
2. Look in the [[contacts.views.archived]] tab.
3. Someone else may own them. Ask your admin.
4. They may have been merged or deleted. An admin can tell from the [audit log](help:audit-log).

## I see the customer but not the chat
You are a follower, not the owner, or the chat is on a number you don't work on. The rule is in [Who sees what](help:who-sees-what).

## A card doesn't show
Set the status filter to all, then try [[work.board.archivedOnly]].

## A page or button is missing
Your permissions don't include it, or the company's package doesn't have the feature. Ask your company admin to check your [[settings.permissions]].
`,
    },
  },
  {
    slug: "automation-not-working", category: "fix", related: ["simple-automation", "flows", "message-not-sent"],
    ar: {
      title: "الأتمتة لم تعمل", summary: "أين تنظر أولاً في القواعد والمسارات.", keywords: "القاعدة ما اشتغلت المسار واقف لا يعمل تلقائي ما يرسل اتمتة لا تعمل",
      body: `
## قاعدة بسيطة
افتح [[settings.menu.automations]] وانظر إلى [[automation.recent]].
- **لا يوجد تشغيل:** القاعدة موقوفة، أو الحدث لم يقع، أو حُدد سير عمل أو رقم أو نموذج آخر.
- **تمت ولم تصل رسالة:** راجع [الرسالة لم تُرسل](help:message-not-sent).
- **فشلت:** اقرأ السبب بجانبها.

## مسار متقدم
افتح المسار ثم [[flows.runs]].
- **تعديلك لا يظهر أثره:** لم تنشره. اضغط [[flows.publishNew]].
- [[flows.st_skipped]]: لم تتحقق شروط الدخول، أو أن العميل دخل من قبل ولا يُسمح بتكراره.
- [[flows.st_waiting]]: ينتظر موعد خطوته التالية.
- [[flows.st_failed]]: افتحه لتقرأ السبب، ثم أصلحه واضغط [[flows.retry]].
- **خطوة مالية لا تعمل:** فعّل [[flows.allowFinance]].
- **كل المسارات واقفة:** ربما ضُغط زر [[flows.pauseAll]].

## حالات لا تعمل فيها الأتمتة
تغيير كل نتائج البطاقات دفعة واحدة، والعملاء المستوردون من ملف. هذا مقصود حتى لا تنطلق رسائل كثيرة.
`,
    },
    en: {
      title: "Automation didn't run", summary: "Where to look first in rules and flows.", keywords: "rule not working flow stuck automation does not send stopped",
      body: `
## A simple rule
Open [[settings.menu.automations]] and look at [[automation.recent]].
- **No run:** the rule is off, the event didn't happen, or another workflow, number or form is chosen.
- **Done but no message:** see [A message wasn't sent](help:message-not-sent).
- **Failed:** read the reason beside it.

## An advanced flow
Open the flow, then [[flows.runs]].
- **Your change has no effect:** it isn't published. Choose [[flows.publishNew]].
- [[flows.st_skipped]]: the entry conditions weren't met, or the customer was in it before and may not repeat.
- [[flows.st_waiting]]: waiting for its next step's time.
- [[flows.st_failed]]: open it to read the reason, fix it, then choose [[flows.retry]].
- **A finance step doesn't work:** turn on [[flows.allowFinance]].
- **All flows stand still:** someone may have used [[flows.pauseAll]].

## When automation doesn't run on purpose
Changing all card results at once, and customers imported from a file. This prevents a flood of messages.
`,
    },
  },
  {
    slug: "campaign-stopped", category: "fix", related: ["campaigns", "avoid-ban", "number-disconnected"],
    ar: {
      title: "الحملة متوقفة أو بطيئة", summary: "لماذا لا ترسل الآن، ومتى تكمل.", keywords: "الحملة واقفة بطيئة لا ترسل متوقفة لم تصل للجميع",
      body: `
افتح الحملة وانظر إلى موعد الدفعة التالية. الأسباب المعتادة:
- خارج أيام الإرسال أو ساعاته. تكمل عند بدايتها.
- بلغ الرقم حده اليومي. تكمل غداً.
- الرقم منقطع. [أعد ربطه](help:number-disconnected).
- الحملة [[campaigns.status_paused]]. اضغط [[campaigns.enable]].
- الحملة [[campaigns.status_draft]] ولم تُطلق بعد.
- حان وقت الإيقاف التلقائي الذي حددته.

## البطء مقصود
الفواصل بين الرسائل تحمي رقمك. تقليلها يزيد خطر الحظر.

## العدد أقل من المتوقع
من فعّل عدم الإزعاج أو كتب كلمة الإيقاف لا يُحسب ولا يستلم.
`,
    },
    en: {
      title: "A campaign is stopped or slow", summary: "Why it isn't sending now, and when it goes on.", keywords: "campaign stuck slow not sending paused not everyone received",
      body: `
Open the campaign and look at the time of the next batch. The usual reasons:
- It is outside the sending days or hours. It goes on when they start.
- The number reached its daily limit. It goes on tomorrow.
- The number is disconnected. [Link it again](help:number-disconnected).
- The campaign is [[campaigns.status_paused]]. Choose [[campaigns.enable]].
- The campaign is a [[campaigns.status_draft]] and wasn't launched.
- The automatic stop time you set has come.

## Slow on purpose
The gaps between messages protect your number. Shortening them raises the risk of a ban.

## Fewer people than expected
Customers with do not disturb, or who wrote a stop word, aren't counted and don't receive it.
`,
    },
  },
  {
    slug: "subscription", category: "fix", related: ["sign-in"],
    ar: {
      title: "حالة الاشتراك والحدود", summary: "رسائل «الخدمة موقوفة» وانتهاء الاشتراك وبلوغ حد الموظفين أو الأرقام.", keywords: "اشتراك انتهى موقوف تجديد باقة حد الموظفين ترقية تجربة الخدمة متوقفة",
      body: `
## قبل الانتهاء
يظهر لمدير الشركة شريط بموعد التجديد. وبعد الانتهاء توجد مهلة تعمل فيها الخدمة، ثم تتوقف.

## الخدمة متوقفة
- [[unavailable.suspended_title]]: انتهى الاشتراك، وتعود الخدمة عند التجديد.
- [[unavailable.paused_title]]: إيقاف مؤقت متفق عليه.

بياناتكم محفوظة في الحالتين. لا تصل ولا تُرسل رسائل أثناء التوقف.

## بلغتُ الحد
لكل باقة عدد من الموظفين والأرقام. أوقف حساباً لا تستخدمه، أو اطلب من الدعم إضافة أو باقة أكبر.

## ميزة لا تظهر
قد لا تكون في باقتك. تواصل مع الدعم من أسفل هذه الصفحة.
`,
    },
    en: {
      title: "Subscription status and limits", summary: "\"Service stopped\" messages, renewal, and reaching the limit of employees or numbers.", keywords: "subscription expired suspended renew package limit users upgrade trial service stopped",
      body: `
## Before it ends
The company admin sees a bar with the renewal date. After the end date there is a grace period with the service still on, and then it stops.

## The service is stopped
- [[unavailable.suspended_title]]: the subscription ended; the service returns when it is renewed.
- [[unavailable.paused_title]]: an agreed temporary stop.

Your data is kept in both cases. No messages come in or go out meanwhile.

## I reached the limit
Each package has a number of employees and numbers. Switch off an account you don't use, or ask support for an extra or a larger package.

## A feature doesn't show
It may not be in your package. Contact support at the bottom of this page.
`,
    },
  },
];
