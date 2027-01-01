import type { Article } from "../types";

export const WORK: Article[] = [
  {
    slug: "cards", category: "work", features: ["work", "amounts"], pages: ["/work"], related: ["set-up-workflows", "tasks", "bulk-actions"],
    ar: {
      title: "البطاقات ولوحة سير العمل", summary: "افتح بطاقة، وحركها بين المراحل، وأغلقها بسبب.", keywords: "طلب طلبات تذكرة فرصة بطاقه لوحة كانبان مرحلة سحب اغلاق خسارة فوز pipeline",
      body: `
البطاقة طلب أو شكوى أو صفقة لعميل. ولكل نوع عمل لوحة بمراحله، والبطاقة تتحرك فيها حتى تُغلق.

![لوحة سير العمل](board)

## بطاقة جديدة
من ملف العميل اضغط [[contacts.newTicket]]. وقد تُفتح وحدها من نموذج أو أتمتة.

## من أنشأ البطاقة
يظهر في بياناتها [[work.item.createdBy]]:
- **اسم الموظف** إذا أنشأها بيده، أو عبّأ نموذجاً فتحه من داخل النظام.
- **العميل** إذا جاءت من رابط النموذج أو من نموذج في موقعك.
- الأتمتة أو API أو الاستيراد إذا لم ينشئها شخص.

## تحريك البطاقة
اسحبها إلى المرحلة التالية. على الهاتف افتح البطاقة واختر المرحلة.

اضغط على البطاقة لتظهر بياناتها بجانب اللوحة، أو [[work.panel.fullPage]] لكل التفاصيل. وزر المحادثة يفتح واتساب العميل في الصفحة نفسها.

## الإغلاق
اختر [[work.item.close.won]] أو [[work.item.close.lost]] أو [[work.item.close.abandoned]]. وقد يُطلب سبب من قائمة يحددها المدير، ويمكن اختيار [[work.item.otherReason]] وكتابته.

لإرجاعها اضغط [[work.item.reopen]].

## البحث والتصفية
صفِّ حسب الموظف والحالة والفترة، أو حوّل العرض إلى [[work.board.listView]]. البطاقات الخاسرة تظهر بالأحمر.

## بطاقة اختفت
البطاقة التي لا يتغير عليها شيء مدة طويلة تنتقل إلى الأرشيف. اختر [[work.board.archivedOnly]] لتجدها، ثم [[work.item.restore]]. المدة تُضبط من [[settings.menu.customers]].
`,
    },
    en: {
      title: "Cards and the workflow board", summary: "Open a card, move it through stages and close it with a reason.", keywords: "ticket request deal opportunity kanban board pipeline stage drag close won lost",
      body: `
A card is a customer's request, complaint or deal. Each kind of work has a board with its own stages, and a card moves along until it is closed.

![The workflow board](board)

## A new card
In the customer's file choose [[contacts.newTicket]]. Forms and automation can also open cards.

## Who created a card
Its data shows [[work.item.createdBy]]:
- **The employee's name** if they made it by hand, or filled in a form they opened inside the program.
- **The customer** if it came from a form's link or a form on your website.
- Automation, the API or the import if no person made it.

## Moving a card
Drag it to the next stage. On a phone, open the card and choose the stage.

Click a card to see its data beside the board, or [[work.panel.fullPage]] for everything. The chat button opens the customer's WhatsApp on the same page.

## Closing
Choose [[work.item.close.won]], [[work.item.close.lost]] or [[work.item.close.abandoned]]. You may be asked for a reason from the admin's list, or choose [[work.item.otherReason]] and write it.

To bring it back choose [[work.item.reopen]].

## Searching and filtering
Filter by employee, status and period, or switch to [[work.board.listView]]. Lost cards show in red.

## A card disappeared
A card with no change for a long time moves to the archive. Choose [[work.board.archivedOnly]] to find it, then [[work.item.restore]]. The period is set in [[settings.menu.customers]].
`,
    },
  },
  {
    slug: "set-up-workflows", category: "work", features: ["pipelines_setup"], pages: ["/settings/types"], related: ["cards", "fields-and-tags", "forms"],
    ar: {
      title: "إعداد سير العمل ومراحله", summary: "أنشئ لوحة جديدة بمراحلها وحقولها وأسباب إغلاقها.", keywords: "مراحل حقول انشاء لوحة سير عمل جديد تعديل المرحلة اسباب الخسارة عنوان البطاقة",
      body: `
من [[nav.settings]] › [[settings.menu.types]]، ولمدير الشركة فقط.

## سير عمل جديد
1. اضغط [[settings.workTypes.new]] واكتب الاسم.
2. أضف [[settings.workTypes.stages]] بالترتيب الذي تريده في اللوحة.
3. أضف [[settings.workTypes.fields]]: نص، رقم، مبلغ، تاريخ، اختيار، ملفات. واجعل المهم منها [[settings.workTypes.required]].
4. في [[settings.workTypes.closing]] حدد طرق الإغلاق وما يُطلب من الموظف عند كل واحدة.
5. احفظ.

## عنوان البطاقة
[[settings.workTypes.titleTemplate]] يكتب العنوان وحده، مثل اسم العميل ثم رقم البطاقة.

## تعديل سير عمل يعمل
- تغيير الأسماء والترتيب آمن في أي وقت.
- إذا حذفت مرحلة فيها بطاقات، يسألك النظام إلى أين تنتقل.
- إذا حذفت حقلاً، تختفي قيمه من الشاشة.

## لم أعد أحتاجه
استخدم [[settings.workTypes.hide]] ليختفي مع بقاء بطاقاته. الحذف متاح فقط إذا كان فارغاً.
`,
    },
    en: {
      title: "Setting up workflows and stages", summary: "Create a board with its stages, fields and closing reasons.", keywords: "stages fields create board new workflow edit stage lost reasons card title pipeline",
      body: `
In [[nav.settings]] › [[settings.menu.types]], for company admins only.

## A new workflow
1. Choose [[settings.workTypes.new]] and name it.
2. Add [[settings.workTypes.stages]] in the order you want on the board.
3. Add [[settings.workTypes.fields]]: text, number, amount, date, choice, files. Mark the important ones [[settings.workTypes.required]].
4. Under [[settings.workTypes.closing]] choose the ways to close and what employees must give for each.
5. Save.

## Card title
[[settings.workTypes.titleTemplate]] writes the title by itself, such as the customer's name and the card number.

## Changing a workflow in use
- Renaming and reordering is safe at any time.
- If you delete a stage that has cards, the program asks where they should go.
- If you delete a field, its values disappear from the screen.

## No longer needed
Use [[settings.workTypes.hide]]: it goes away and its cards stay. Deleting is only possible when it is empty.
`,
    },
  },
  {
    slug: "tasks", category: "work", features: ["tasks"], pages: ["/tasks"], related: ["cards", "simple-automation"],
    ar: {
      title: "المهام والتذكير", summary: "لا تنسَ متابعة: مهمة بموعد وتذكير، لك أو لزميلك.", keywords: "مهمة تذكير موعد متابعة متأخرة ريمايندر تاسك",
      body: `
![صفحة المهام](tasks)

## مهمة جديدة
1. من [[nav.tasks]] اضغط [[tasks.new]]. أو من ملف العميل أو البطاقة لتُربط به.
2. اكتب العنوان، وحدد [[tasks.fields.due]] و[[tasks.fields.assignee]].
3. اختر [[tasks.fields.remind]]: قبلها بدقائق أو بيوم.

يصل تنبيه لمن أُسندت إليه، ثم التذكير في وقته. ومهمة من [ملاحظة فيها @](help:inbox) تظهر هنا أيضاً.

## القوائم
- [[tasks.views.mine]]: مقسمة إلى متأخرة، واليوم، والقادمة.
- [[tasks.views.created]]: ما طلبته من زملائك.
- [[tasks.views.team]]: للمدير ومن له صلاحية مهام الفريق.
- [[tasks.views.done]].

الرقم الأحمر على [[nav.tasks]] هو عدد مهامك المتأخرة.
`,
    },
    en: {
      title: "Tasks and reminders", summary: "Never miss a follow-up: a task with a due time and a reminder, for you or a colleague.", keywords: "task reminder due follow up late to do",
      body: `
![The tasks page](tasks)

## A new task
1. On [[nav.tasks]] choose [[tasks.new]]. Or start from a customer or card to link it.
2. Write the title, and set [[tasks.fields.due]] and [[tasks.fields.assignee]].
3. Choose [[tasks.fields.remind]]: minutes or a day before.

The person is alerted at once, then reminded at the time. A task from a [note with @](help:inbox) shows here too.

## Views
- [[tasks.views.mine]]: split into late, today and coming.
- [[tasks.views.created]]: what you asked colleagues to do.
- [[tasks.views.team]]: for admins and anyone with the team tasks permission.
- [[tasks.views.done]].

The red number on [[nav.tasks]] is how many of your tasks are late.
`,
    },
  },
  {
    slug: "forms", category: "work", features: ["forms"], pages: ["/forms", "/settings/forms"], related: ["cards", "complaints-and-ratings", "merge-archive-delete"],
    ar: {
      title: "النماذج: روابط يعبئها العميل", summary: "ابنِ نموذجاً، وأرسل رابطه، أو ضعه في موقعك.", keywords: "فورم استمارة نموذج رابط تعبئة موقع تضمين ووردبريس استبيان form",
      body: `
## بناء نموذج
1. من [[nav.settings]] › [[settings.menu.forms]] اضغط [[forms.new]].
2. اكتب العنوان والمقدمة، ثم أضف الأسئلة من [[forms.builder.addField]].
3. لكل سؤال اختر [[forms.builder.mapsTo]]: اسم العميل، أو هاتفه، أو حقل في ملفه أو بطاقته.
4. اختر سير العمل في [[forms.builder.createType]] إذا أردت أن يفتح بطاقة.
5. اكتب رسالة الشكر واحفظ.

يقرر [[forms.builder.duplicate]] متى يُضاف الرد إلى عميل موجود في هذا النموذج وحده. وإلا فقاعدة الشركة.

يستطيع مبرمجك إنشاء النماذج وحقولها [عبر الـAPI](help:api) أيضاً.

! لا بد من سؤال للهاتف محفوظ في [[forms.maps.contact_phone]]، حتى يعرف النظام صاحب الإرسال.

## مشاركته
من صفحة [[nav.forms]]:
- [[formsPage.copy]] وأرسله على واتساب أو ضعه في إعلانك.
- [[formsPage.open]] لتعبئه بنفسك أثناء المكالمة، ويُسجَّل اسمك على البطاقة. ولإرساله إلى عميل استخدم زر النسخ، لا الرابط الذي فتحته.
- [[formsPage.embedCopy]] لتضعه داخل موقعك.

وفي القوالب يمكنك إدراج رابط النموذج كمتغير، فيُعرف العميل من رابطه الشخصي.

## ماذا يحدث عند الإرسال
يُضاف الإرسال إلى العميل الموجود أو ينشئ عميلاً جديداً، وتُفتح البطاقة وتُسند لمسؤوله. وتستطيع بناء أتمتة تبدأ من [[event:form.submitted]].

## الملفات
يقبل النموذج ملفات حتى 16 ميغابايت للملف.
`,
    },
    en: {
      title: "Forms: links customers fill in", summary: "Build a form, send its link or put it on your website.", keywords: "form link fill survey website embed wordpress questionnaire",
      body: `
## Building a form
1. In [[nav.settings]] › [[settings.menu.forms]] choose [[forms.new]].
2. Write the title and introduction, then add questions with [[forms.builder.addField]].
3. For each question choose [[forms.builder.mapsTo]]: the customer's name, phone, or a field in their file or card.
4. Choose a workflow under [[forms.builder.createType]] if it should open a card.
5. Write the thank-you message and save.

[[forms.builder.duplicate]] decides, for this form only, when an answer joins a customer you already have. Otherwise the company rule applies.

Your developer can also create forms and their fields [through the API](help:api).

! One question must be saved in [[forms.maps.contact_phone]], so the program knows who sent it.

## Sharing it
On the [[nav.forms]] page:
- [[formsPage.copy]] and send it on WhatsApp or put it in your ad.
- [[formsPage.open]] to fill it in yourself during a call; your name is kept on the card. To send it to a customer use the copy button, not the address you opened.
- [[formsPage.embedCopy]] to place it inside your website.

In templates you can insert a form's link as a variable; the customer is then recognised by their personal link.

## What happens on submit
It is added to the existing customer or creates a new one, and the card opens for their owner. You can build automation that starts from [[event:form.submitted]].

## Files
A form accepts files up to 16 MB each.
`,
    },
  },
  {
    slug: "complaints-and-ratings", category: "work", related: ["forms", "simple-automation", "templates"],
    ar: {
      title: "الشكاوى والتقييم ومراجعات جوجل", summary: "من يتابع الشكاوى، وكيف تطلب تقييماً وتوجّه الراضين إلى جوجل.", keywords: "شكوى شكاوي تقييم ريفيو جوجل نجوم رضا العملاء مراجعة",
      body: `
## الشكاوى
الشكوى بطاقة تُسند لمسؤول العميل. ومن [[nav.settings]] › [[settings.menu.complaints]] تحدد المدراء الذين يتابعون كل نوع، ويصلهم التنبيه.

## إعداد التقييم
من [[settings.menu.rating]]:
1. ضع [[settings.general.rating_reviewLink]].
2. حدد متى يُعد التقييم جيداً، مثل 4 من 5.
3. اختر من يُنبَّه عند التقييم المنخفض.

## طلب التقييم تلقائياً
1. أنشئ نموذجاً فيه سؤال من نوع [[forms.types.rating]].
2. اكتب قالباً فيه رابط هذا النموذج.
3. أنشئ قاعدة أتمتة: عند إغلاق البطاقة ناجحة، أرسل القالب.
4. أنشئ قاعدة ثانية: عند إرسال نموذج التقييم، إذا كان التقييم جيداً فأرسل رابط جوجل، وإلا فنبّه المدير.

الشرح في [الأتمتة البسيطة](help:simple-automation). ومتوسط التقييم يظهر في [[nav.reports]].
`,
    },
    en: {
      title: "Complaints, ratings and Google reviews", summary: "Who follows complaints, and how to ask for ratings and send happy customers to Google.", keywords: "complaint rating review google stars satisfaction feedback",
      body: `
## Complaints
A complaint is a card given to the customer's owner. In [[nav.settings]] › [[settings.menu.complaints]] you choose the managers who follow each kind and are alerted.

## Setting up ratings
In [[settings.menu.rating]]:
1. Enter your [[settings.general.rating_reviewLink]].
2. Choose from what score a rating is good, such as 4 of 5.
3. Choose who is alerted about a low rating.

## Asking automatically
1. Create a form with a question of type [[forms.types.rating]].
2. Write a template that contains that form's link.
3. Create an automation rule: when a card is closed as won, send the template.
4. Create a second rule: when the rating form is submitted, if the score is good send the Google link, otherwise alert the manager.

See [Simple automation](help:simple-automation). The average rating is in [[nav.reports]].
`,
    },
  },
];
