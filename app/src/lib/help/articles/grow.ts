import type { Article } from "../types";

export const GROW: Article[] = [
  {
    slug: "campaigns", category: "grow", features: ["campaigns"], pages: ["/campaigns"], related: ["avoid-ban", "lists-and-filters", "campaign-stopped"],
    ar: {
      title: "الحملات: رسالة لعدد من العملاء", summary: "اكتب الرسالة، واختر المستلمين، وجرّبها، ثم أطلقها على مهل.", keywords: "الغاء الاشتراك ايقاف الرسائل سطر الايقاف حملة ارسال جماعي برودكاست عرض تسويق رسالة للكل broadcast bulk دفعات",
      body: `
! الإرسال الجماعي قد يعرّض الرقم للحظر. اقرأ [حماية الرقم](help:avoid-ban) قبل أول حملة.

## إنشاء حملة
1. من [[nav.campaigns]] اضغط [[campaigns.new]] واكتب اسماً.
2. اكتب [[campaigns.builder.messageText]]، وأضف اسم العميل من الأزرار. يمكن إرفاق صورة أو فيديو أو PDF.
3. اضغط [[campaigns.builder.pickCustomers]]: تُحفظ الحملة مسودة وتفتح صفحة العملاء. حدّد من يستلمها واضغط إضافة فترجع إلى الحملة.
4. اختر رقم الإرسال، ثم [[campaigns.builder.howToSend]].
5. من [[campaigns.builder.testTitle]] أرسلها إلى هاتفك أولاً.
6. اضغط [[campaigns.builder.launchPlain]]، وراجع العدد والرقم والساعات، ثم أكّد.

الحملة الجديدة تبدأ بلا مستلمين دائماً. ولا يعمل زر الإطلاق قبل اختيار العملاء والرقم وكتابة الرسالة. من أوقف الرسائل لا تصله أبداً.

![كتابة الحملة ومعاينتها](campaign)

## سطر إيقاف الرسائل
يُضاف أسفل كل رسالة حملة سطر يخبر العميل كيف يوقفها، وتراه في المعاينة. غيّر صيغته من [[nav.settings]] › [[settings.menu.campaigns]]. الحملات القديمة التي لم يكتمل إرسالها يُضاف السطر لما بقي منها.

## طرق الإرسال
- [[campaigns.builder.mode_now]]
- [[campaigns.builder.mode_scheduled]]
- [[campaigns.builder.mode_drip]]: مجموعة، ثم انتظار، ثم التالية. هذه الأأمن.

## من رقم مسؤول كل عميل
مع [[campaigns.builder.from_owner]] تصل الرسالة من رقم الموظف الذي يعرفه العميل، فيرد عليه مباشرة. تختار أرقام الموظفين المشاركة، ورقماً احتياطياً لمن ليس لمسؤوله رقم.

## اختيار العملاء من صفحتهم
تستطيع أيضاً أن تبدأ من [[nav.contacts]]: حدّد العملاء وأضفهم إلى أي حملة محفوظة كمسودة.

## إيقافها
[[campaigns.disable]] يوقفها مؤقتاً، و[[campaigns.enable]] يكملها من حيث توقفت. من وصلته لا تصله مرة ثانية.
`,
    },
    en: {
      title: "Campaigns: one message to many customers", summary: "Write the message, choose who gets it, test it, then launch it gently.", keywords: "unsubscribe opt out line campaign broadcast bulk message marketing offer drip batches",
      body: `
! Bulk sending can get a number banned. Read [Protect your number](help:avoid-ban) before your first campaign.

## Creating a campaign
1. In [[nav.campaigns]] choose [[campaigns.new]] and name it.
2. Write [[campaigns.builder.messageText]] and add the customer's name from the buttons. You can attach a picture, video or PDF.
3. Choose [[campaigns.builder.pickCustomers]]: the campaign is saved as a draft and the customers page opens. Pick who gets it, press add, and you are back in the campaign.
4. Choose the sending number, then [[campaigns.builder.howToSend]].
5. With [[campaigns.builder.testTitle]] send it to your own phone first.
6. Choose [[campaigns.builder.launchPlain]], check the count, number and hours, then confirm.

A new campaign always starts with nobody in it, and the launch button works only once customers, a number and a message are chosen. Customers who opted out never get it.

![Writing a campaign with its preview](campaign)

## The opt-out line
A line telling customers how to stop these messages is added under every campaign message, and the preview shows it. Change its wording in [[nav.settings]] › [[settings.menu.campaigns]]. Older campaigns still sending get it on what is left.

## Ways to send
- [[campaigns.builder.mode_now]]
- [[campaigns.builder.mode_scheduled]]
- [[campaigns.builder.mode_drip]]: a group, a wait, then the next. This is the safest.

## From each customer's owner
With [[campaigns.builder.from_owner]] the message comes from the employee's number the customer knows, so they reply to that person. You choose which employees' numbers take part, and a fallback number for the rest.

## Picking customers on their page
You can also start on [[nav.contacts]]: pick customers and add them to any campaign saved as a draft.

## Stopping it
[[campaigns.disable]] pauses it, and [[campaigns.enable]] carries on where it stopped. Nobody gets it twice.
`,
    },
  },
  {
    slug: "simple-automation", category: "grow", features: ["automations"], pages: ["/settings/automations"], related: ["flows", "templates", "complaints-and-ratings", "automation-not-working"],
    ar: {
      title: "الأتمتة البسيطة", summary: "قاعدة واحدة: عندما يحدث شيء، إذا تحقق شرط، نفّذ.", keywords: "اتمتة تلقائي رد تلقائي قاعدة ترحيب شرط آلي بوت",
      body: `
## إنشاء قاعدة
1. من [[nav.settings]] › [[settings.menu.automations]] اضغط [[automation.new]].
2. [[automation.editor.when]]: اختر الحدث، مثل [[automation.triggers.form_submitted]].
3. [[automation.editor.if]]: أضف شروطاً، أو اتركها لتعمل دائماً.
4. [[automation.editor.then]]: أضف الإجراءات بالترتيب.
5. [[automation.editor.else]]: ما يحدث إذا لم تتحقق الشروط، وهو اختياري.
6. احفظ وفعّلها.

### مثال: ترحيب بالعميل الجديد
عندما: [[automation.triggers.contact_created]]. نفّذ: [[automation.actions.send_template]] ثم [[automation.actions.create_task]] لمسؤول العميل.

## القواعد الأساسية
في أعلى الصفحة قواعد جاهزة للتوزيع حسب الرقم، ويمكن إيقافها.

## من أي رقم تُرسل؟
في خطوة الرسالة اختر [[automation.editor.from]]:
- [[automation.editor.fromChat]]: الرقم الذي بينك وبين العميل الآن.
- [[automation.editor.fromOwner]]: رقم الموظف المسؤول وقت الإرسال، حتى لو تغيّر المسؤول. إذا لم يكن له رقم، تُرسل من آخر محادثة.
- رقم محدد تختاره. إذا حُذف هذا الرقم لا تُرسل من غيره، ويظهر السبب في السجل.

الاختيار نفسه موجود في الأتمتة المتقدمة.

## الرسائل والدوام
الرسائل الآلية تلتزم بساعات الدوام إذا فعّلت ذلك من [[settings.menu.region]]. ولا تصل من فعّل عدم الإزعاج.

## إلغاء رسائل آلية لم تُرسل بعد
إذا كتبت قاعدة أو نظام خارجي رسائل كثيرة بالخطأ، فإيقاف القاعدة لا يلغي ما كُتب. افتح [[settings.menu.automations]]، ويظهر أعلى الصفحة عدد الرسائل المنتظرة لكل رقم ونموذج من نصها. اضغط [[automation.waiting.cancel]] أو [[automation.waiting.cancelAll]] واكتب كلمة التأكيد. لا يتأثر ما جدوله الموظفون ولا الحملات.

> لا يكتب البرنامج أي نص من عنده. كل رسالة من قوالبك أو من نص كتبته.

## بسيطة أم متقدمة؟
للانتظار أياماً، أو البدء في موعد، أو إصدار فواتير، استخدم [الأتمتة المتقدمة](help:flows).
`,
    },
    en: {
      title: "Simple automation", summary: "One rule: when something happens, if a condition is true, do this.", keywords: "automation automatic reply auto rule welcome condition bot",
      body: `
## Creating a rule
1. In [[nav.settings]] › [[settings.menu.automations]] choose [[automation.new]].
2. [[automation.editor.when]]: choose the event, such as [[automation.triggers.form_submitted]].
3. [[automation.editor.if]]: add conditions, or leave them out to run always.
4. [[automation.editor.then]]: add actions in order.
5. [[automation.editor.else]]: what happens when conditions aren't met; optional.
6. Save it and switch it on.

### Example: welcoming a new customer
When: [[automation.triggers.contact_created]]. Do: [[automation.actions.send_template]], then [[automation.actions.create_task]] for the customer's owner.

## Built-in rules
At the top of the page are ready rules that hand out customers by number. They can be switched off.

## Which number does it go from?
In a message step choose [[automation.editor.from]]:
- [[automation.editor.fromChat]]: the number between you and the customer now.
- [[automation.editor.fromOwner]]: the owner's number at the time of sending, even if the owner has changed. If they have none, it goes from the latest chat.
- A number you choose. If it is deleted, the message doesn't go from another one, and the log says why.

Advanced automation has the same choice.

## Messages and hours
Automatic messages keep to company hours if you turned that on in [[settings.menu.region]]. They never go to customers with do not disturb.

> The program writes no text of its own. Every message comes from your templates or a text you wrote.

## Cancelling automatic messages not sent yet
If a rule or an outside system wrote many messages by mistake, switching the rule off does not cancel them. Open [[settings.menu.automations]]: the top of the page shows how many are waiting on each number, with a sample of the text. Press [[automation.waiting.cancel]] or [[automation.waiting.cancelAll]] and type the word to confirm. What employees scheduled and campaigns are not affected.

## Simple or advanced?
To wait for days, start at a set time or issue invoices, use [Advanced automation](help:flows).
`,
    },
  },
  {
    slug: "flows", category: "grow", features: ["flows", "flows_time", "flows_branches", "flows_finance", "flows_api"], pages: ["/settings/flows"], related: ["flow-reference", "simple-automation", "automation-not-working"],
    ar: {
      title: "الأتمتة المتقدمة", summary: "مسار من عدة خطوات: ينتظر، ويتفرع، ويصدر فواتير، ويعمل في موعد.", keywords: "مسار مسارات اتمتة متقدمة فاتورة شهرية اشتراك تذكير متأخر جدولة انتظار فروع workflow flow",
      body: `
المسار سلسلة خطوات ينفذها النظام وحده. يتذكر مكانه أثناء الانتظار، ولا ينفذ الخطوة مرتين. وقد تشمل باقة شركتك بعض أجزائه فقط.

## أول مسار
1. افتح [[nav.settings]] › [[settings.menu.flows]] واختر مثالاً أو [[flows.new]].
2. في [[flows.starts]] اختر حدثاً أو موعداً أو تاريخاً، أو اتركه يدوياً.
3. أضف الخطوات بالترتيب واكتب نصوص الرسائل بنفسك.
4. أكمل النقاط التي تظهر، ثم اضغط [[flows.publish]].

التعديل بعد النشر يبقى مسودة حتى تنشره. من بدأ قبل التعديل يكمل على الإصدار القديم.

## مثال: فاتورة اشتراك شهرية
1. أضف وسماً مثل «مشترك» لعملاء الاشتراك.
2. اختر مثال «فاتورة اشتراك شهرية»، وحدد الوسم واليوم والساعة.
3. اختر الخدمة من الكتالوج، فيُؤخذ سعرها وضريبتها منه.
4. فعّل [[flows.allowFinance]]. بدونه لا تعمل خطوات الإصدار والدفعات والمصروفات.
5. انشر المسار.

للتذكير استخدم مثال «تذكير بفاتورة متأخرة»، وهو يتوقف وحده عند السداد.

## الحماية من الأخطاء
- حد يومي لعدد الرسائل الآلية لكل عميل.
- [[flows.stopOn]]: مثل إيقاف التذكير إذا دُفعت الفاتورة.
- إيقاف تلقائي للمسار الذي يدور في حلقة.
- زر [[flows.pauseAll]].
- لا توجد خطوة تحذف شيئاً أو تغيّر صلاحية أو تطلق حملة.

## متابعة ما حدث
[[flows.runs]] يعرض كل خطوة ونتيجتها. من التشغيل الفاشل اضغط [[flows.retry]] بعد إصلاح السبب.

كل الأحداث والخطوات والمتغيرات في [مرجع الأتمتة المتقدمة](help:flow-reference).
`,
    },
    en: {
      title: "Advanced automation", summary: "A flow of several steps: it waits, branches, issues invoices and runs on a schedule.", keywords: "flow workflow advanced automation monthly invoice subscription overdue reminder schedule wait branch",
      body: `
A flow is a chain of steps the program carries out by itself. It remembers its place while waiting and never does a step twice. Your company's package may include only some of its parts.

## Your first flow
1. Open [[nav.settings]] › [[settings.menu.flows]] and choose an example or [[flows.new]].
2. Under [[flows.starts]] choose an event, a time or a date, or leave it to be started by hand.
3. Add the steps in order and write the messages yourself.
4. Complete the points shown, then choose [[flows.publish]].

Changes after publishing stay a draft until you publish them. Runs that started earlier finish on the old version.

## Example: a monthly subscription invoice
1. Give subscribing customers a tag, such as "subscriber".
2. Choose the monthly subscription invoice example and set the tag, day and time.
3. Choose the service from the catalogue; its price and tax are taken from there.
4. Turn on [[flows.allowFinance]]. Without it the steps that issue, take payments or record expenses don't work.
5. Publish.

For reminders use the overdue invoice example, which stops by itself once the invoice is paid.

## Protection from mistakes
- A daily limit of automatic messages per customer.
- [[flows.stopOn]]: for example, stop reminding once the invoice is paid.
- A flow going round in a loop is switched off.
- A [[flows.pauseAll]] button.
- No step deletes anything, changes permissions or launches a campaign.

## Following what happened
[[flows.runs]] shows every step and its result. On a failed run choose [[flows.retry]] after fixing the cause.

All events, steps and variables are in the [Advanced automation reference](help:flow-reference).
`,
    },
  },
  {
    slug: "flow-reference", category: "grow", related: ["flows", "api"],
    ar: {
      title: "مرجع الأتمتة المتقدمة", summary: "كل حدث وخطوة ومتغير متاح في المسارات.", keywords: "قائمة الاحداث الاجراءات الخطوات المتغيرات مرجع",
      body: `
هذه القائمة تُكتب من البرنامج نفسه، فهي دائماً مطابقة لما فيه.

## من أين يبدأ المسار
@flow-events

## الخطوات المتاحة
@flow-actions

## المتغيرات
انسخ المتغير بين الأقواس، أو أدرجه من القائمة تحت خانة النص.

@flow-variables
`,
    },
    en: {
      title: "Advanced automation reference", summary: "Every event, step and variable available in flows.", keywords: "list events actions steps variables reference",
      body: `
This list is written by the program itself, so it always matches what it can do.

## What a flow can start from
@flow-events

## Available steps
@flow-actions

## Variables
Copy the variable with its brackets, or insert it from the list under a text box.

@flow-variables
`,
    },
  },
  {
    slug: "reports", category: "grow", features: ["reports"], pages: ["/reports"], related: ["finance-reports", "cards"],
    ar: {
      title: "التقارير", summary: "سرعة الرد وأداء الفريق والبطاقات والعملاء خلال أي فترة.", keywords: "تقرير احصائيات اداء الموظفين سرعة الرد ارقام مبيعات",
      body: `
في [[nav.reports]] حدد الفترة أولاً، ثم صفِّ حسب الموظف أو سير العمل أو الرقم. السهم بجانب كل رقم يقارنه بالفترة السابقة.

![التقارير](reports)

## الأقسام
- [[reports.tab_overview]]: أهم الأرقام وحركتها.
- [[reports.tab_work]]: البطاقات الناجحة والخاسرة وأسبابها.
- [[reports.tab_customers]]: من أين جاء العملاء، ومن مسؤولهم.
- [[reports.tab_chats]]: كم ينتظر العميل أول رد، ومتى يكتب العملاء.
- [[reports.tab_team]]: رسائل كل موظف وسرعة رده ومهامه.

## كيف تُحسب سرعة الرد
من أول رسالة للعميل حتى أول رد من موظف. والرقم المعروض هو الوسيط: نصف الردود أسرع منه ونصفها أبطأ. لذلك لا يفسده رد واحد متأخر جداً.

للتنزيل اضغط [[reports.csv]].
`,
    },
    en: {
      title: "Reports", summary: "Reply speed, team performance, cards and customers over any period.", keywords: "report statistics team performance reply time numbers sales",
      body: `
On [[nav.reports]] choose the period first, then filter by employee, workflow or number. The arrow beside each figure compares it with the period before.

![Reports](reports)

## Sections
- [[reports.tab_overview]]: the main figures and their trend.
- [[reports.tab_work]]: won and lost cards, and why.
- [[reports.tab_customers]]: where customers came from and who owns them.
- [[reports.tab_chats]]: how long customers wait for a first reply, and when they write.
- [[reports.tab_team]]: each employee's messages, reply speed and tasks.

## How reply speed is measured
From the customer's first message to the first reply by an employee. The figure is the median: half the replies were faster and half slower, so one very late reply doesn't distort it.

To download, choose [[reports.csv]].
`,
    },
  },
];
