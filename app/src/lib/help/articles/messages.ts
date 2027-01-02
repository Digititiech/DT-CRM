import type { Article } from "../types";

export const MESSAGES: Article[] = [
  {
    slug: "link-number", category: "messages", features: ["numbers"], pages: ["/settings/numbers"], related: ["number-disconnected", "avoid-ban", "employees"],
    ar: {
      title: "ربط رقم واتساب", summary: "أضف رقماً وامسح رمز QR من هاتفه، وحدد من يعمل عليه.", keywords: "ربط واتس واتساب باركود qr رمز كيو ار مسح رقم جديد اضافة رقم توصيل الجهاز المرتبط مرتبط بحساب اخر لا يمكن ربط الرقم شركتين",
      body: `
![صفحة الأرقام](numbers)

## قبل أن تبدأ
- الهاتف الذي عليه الرقم بيدك، وعليه إنترنت.
- إذا كان الرقم مربوطاً ببرنامج آخر، فافصله منه أولاً.

## خطوات الربط
1. افتح [[nav.settings]] › [[settings.menu.numbers]].
2. من [[settings.addNumber]] اكتب اسماً للرقم واختر نوعه ومسؤوله.
3. اضغط [[settings.link]] ليظهر الرمز.
4. في الهاتف افتح واتساب، ثم «الأجهزة المرتبطة»، ثم «ربط جهاز»، وامسح الرمز.
5. انتظر حتى تصير الحالة [[settings.statuses.connected]].

الرمز يتجدد تلقائياً، فلا تقلق إذا انتهت مدته. ثم تُسحب المحادثات السابقة من الهاتف خلال دقائق.

## الرقم مرتبط بحساب آخر
يعمل الرقم في شركة واحدة في كل وقت. إذا كان مربوطاً بحساب آخر في البرنامج، يُفصل فوراً وتظهر الرسالة «[[settings.linkRefused.in_use]]»، ولا تُنقل أي محادثة. افصله من الحساب الآخر بزر [[settings.unlink]] ثم أعد المحاولة. لديك أكثر من شركة؟ خصص لكل شركة رقماً، وتنقّل بينها بحساب دخول واحد.

## أنواع الأرقام
- [[settings.types.sales]]: من يكتب عليه لأول مرة يصبح عميلاً لصاحب الرقم.
- [[settings.types.customer_service]]: رقم مشترك. العميل الجديد يذهب إلى المسؤول الافتراضي.
- [[settings.types.promotion]]: مخصص للحملات، حتى لا تتأثر أرقام العمل اليومية.

## من يعمل على الرقم
للرقم مسؤول واحد، ويمكن أن تضيف من [[settings.handlers]] موظفين آخرين. لا يرسل الموظف من رقم لا يعمل عليه.

## حذف رقم
يُحذف الرقم نهائياً من الشركة، وتنتقل محادثاته إلى [[inbox.pastNumbers]]. إعادة ربط الرقم نفسه لاحقاً لا تعيدها إلى مكانها.

! الربط عبر الأجهزة المرتبطة ليس خدمة رسمية من واتساب، وقد يُحظر رقم يُستخدم للإرسال الجماعي. اقرأ [حماية الرقم من الحظر](help:avoid-ban).
`,
    },
    en: {
      title: "Link a WhatsApp number", summary: "Add a number, scan its QR code from the phone, and choose who works on it.", keywords: "connect whatsapp qr code scan barcode add number linked device pair another account already linked two companies",
      body: `
![The numbers page](numbers)

## Before you start
- Have the phone with that number in hand, connected to the internet.
- If the number is linked to another program, unlink it there first.

## Linking
1. Open [[nav.settings]] › [[settings.menu.numbers]].
2. Under [[settings.addNumber]] give the number a name, a type and an owner.
3. Choose [[settings.link]] to show the code.
4. On the phone open WhatsApp, then Linked devices, then Link a device, and scan the code.
5. Wait until the status is [[settings.statuses.connected]].

The code renews itself, so don't worry if it expires. Earlier chats are then read from the phone within minutes.

## The number is linked to another account
A number works in one company at a time. If it is linked to another account in the program, it is disconnected at once and you see “[[settings.linkRefused.in_use]]”; no chat is brought over. Unlink it in the other account with [[settings.unlink]], then try again. Have more than one company? Give each its own number, and switch between them with one sign-in.

## Kinds of numbers
- [[settings.types.sales]]: whoever writes to it for the first time becomes a customer of the number's owner.
- [[settings.types.customer_service]]: a shared number. New customers go to the default owner.
- [[settings.types.promotion]]: kept for campaigns, so your daily numbers aren't affected.

## Who works on the number
A number has one owner, and you can add other employees under [[settings.handlers]]. An employee can't send from a number they don't work on.

## Deleting a number
The number leaves the company for good and its chats move to [[inbox.pastNumbers]]. Linking the same number again later does not bring them back to it.

! Linking through linked devices is not an official WhatsApp service, and a number used for bulk sending can be banned. Read [Protect your number](help:avoid-ban).
`,
    },
  },
  {
    slug: "number-disconnected", category: "fix", related: ["link-number", "message-not-sent"],
    ar: {
      title: "الرقم انقطع أو لا تصل رسائله", summary: "ماذا تفعل عندما يظهر أن الرقم منقطع.", keywords: "انقطع منفصل غير متصل مفصول الرسائل ما توصل لا تصل واتساب وقف طلع disconnected",
      body: `
عند الانقطاع يظهر تنبيه في [[nav.home]] ويصل تنبيه للمسؤولين. الرسائل الجديدة على الرقم لا تصل إلى البرنامج حتى يرجع الربط.

## جرّب بالترتيب
1. افتح [[nav.settings]] › [[settings.menu.numbers]] واضغط [[settings.refresh]].
2. تأكد أن الهاتف يعمل وعليه إنترنت، وافتح واتساب فيه دقيقة.
3. في الهاتف راجع «الأجهزة المرتبطة». إذا اختفى الربط، فاضغط [[settings.link]] وامسح الرمز من جديد.

## متصل لكن المزامنة متأخرة
يقرأ البرنامج محادثات كل رقم كل 5 دقائق، ومع كل رسالة جديدة. إذا مرت 15 دقيقة دون قراءة ظهر تحذير أصفر في [[nav.home]] و[[nav.notifications]] بدل «متصل». جرّب الخطوات نفسها. ترى وقت آخر مزامنة في [[settings.menu.numbers]].

## لماذا ينقطع؟
- أُزيل الجهاز من «الأجهزة المرتبطة» في الهاتف.
- لم يُفتح واتساب على الهاتف مدة طويلة.
- أُعيد تثبيت واتساب أو تغيّر الهاتف.
- قيّد واتساب الرقم. ستظهر رسالة بذلك في الهاتف نفسه.

## الرسائل التي وصلت أثناء الانقطاع
تبقى على الهاتف. بعد الربط اضغط [[settings.historySync]] إذا لم تظهر في البرنامج.
`,
    },
    en: {
      title: "The number is disconnected or messages don't arrive", summary: "What to do when a number shows as disconnected.", keywords: "disconnected offline not receiving messages whatsapp stopped logged out",
      body: `
When a number drops, [[nav.home]] shows a warning and the people responsible are alerted. New messages on it don't reach the program until it is linked again.

## Try in this order
1. Open [[nav.settings]] › [[settings.menu.numbers]] and choose [[settings.refresh]].
2. Check the phone is on and online, and open WhatsApp on it for a minute.
3. On the phone look at Linked devices. If the link is gone, choose [[settings.link]] and scan the code again.

## Connected, but the sync is late
The program reads each number's chats every 5 minutes and with each new message. After 15 minutes without a reading, [[nav.home]] and [[nav.notifications]] show a yellow warning instead of "connected". Try the same steps. The last sync time is under [[settings.menu.numbers]].

## Why it happens
- The device was removed from Linked devices on the phone.
- WhatsApp wasn't opened on the phone for a long time.
- WhatsApp was reinstalled or the phone changed.
- WhatsApp restricted the number. The phone itself shows a message about it.

## Messages that came in meanwhile
They are still on the phone. After linking, choose [[settings.historySync]] if they don't appear in the program.
`,
    },
  },
  {
    slug: "inbox", category: "messages", features: ["inbox", "notes"], pages: ["/inbox"], related: ["files-and-scheduling", "share-and-transfer", "templates", "who-sees-what"],
    ar: {
      title: "صفحة الرسائل والرد على العملاء", summary: "محادثة واحدة لكل عميل، والرد، ومن قرأ ومتى، والملاحظات الداخلية.", keywords: "محادثة جديدة بدء محادثة مراسلة عميل جديد محادثة واحدة عدد الرسائل غير المقروءة وقت القراءة وقت الارسال مين قرأ محادثات شات دردشة رد رسايل انبوكس صندوق الوارد غير مقروءة نجمة تمييز ملاحظة منشن",
      body: `
الصفحة ثلاثة أجزاء: قائمة المحادثات، والمحادثة المفتوحة، وملف العميل. على الهاتف تظهر واحدة بعد الأخرى.

![صفحة الرسائل](inbox)

## محادثة واحدة لكل عميل
لكل عميل محادثة واحدة، مهما كان الرقم الذي كتب عليه أو الموظف الذي رد عليه. كل رسالة مكتوب تحتها الرقم الذي مرّت منه ومن أرسلها. وإذا تغيّر المسؤول، يجد المسؤول الجديد المحادثة كاملة ويرد من رقمه.

إذا كان للعميل رقمان مسجلان كعميلين، [ادمجهما](help:merge-archive-delete) فتصير المحادثة واحدة.

## غير المقروءة
العدد هو رسائل العميل التي لم يقرأها المسؤول عنه. يختفي عند المدير والموظف معاً في هذه الحالات:
- فتح المسؤول المحادثة في البرنامج.
- قرأها من واتساب على هاتف رقمه.
- رد أي شخص على العميل، أو ضغط [[inbox.markRead]].

فتح المدير لمحادثة موظف لا يغيّر العدد، فيبقى المدير يعرف ما لم يُقرأ. وإذا كان العميل بلا مسؤول، فأول من يفتحها يُعد قارئها.

### تعيين محادثات تختارها كمقروءة
1. اضغط [[inbox.pickChats]] أعلى القائمة.
2. حدد المحادثات التي تريدها، أو كل الظاهر. لتضييق الظاهر استخدم التبويبات والأرقام والبحث.
3. اضغط [[inbox.markRead]] أو [[inbox.markUnread]].

### ماذا يرى العميل؟
عندما تُعد الرسالة مقروءة في البرنامج تظهر للعميل علامة القراءة الزرقاء خلال ثوانٍ، وكذلك عند [[inbox.markRead]]. لا تظهر إذا كانت علامات القراءة متوقفة في واتساب على هاتف الرقم. وفتح المدير لمحادثة موظف لا يُظهرها.

## من أرسل، ومتى وصلت، ومتى قُرئت
اضغط الوقت تحت أي رسالة. الصادرة تعرض وقت الإرسال والوصول وقراءة العميل. والواردة تعرض وقت الوصول ومن قرأها ومتى. الرسائل الأقدم من هذا التحديث قد لا يكون وقتها مسجلاً، والعميل الذي أوقف علامات القراءة في واتساب لا يظهر وقت قراءته.

## التبويبات
- [[inbox.filters.mine]]: عملاء أنت مسؤول عنهم.
- [[inbox.filters.unread]]: ما لم يقرأه المسؤول، ومعه عدد الرسائل.
- [[inbox.filters.unassigned]]: عملاء بلا مسؤول.
- [[inbox.filters.starred]]: رسائل ميّزتها بنجمة.
- [[inbox.filters.groups]]: مجموعات واتساب.

## الرد
اكتب واضغط [[inbox.send]]. على كل رسالة خيارات: [[inbox.reply]] و[[inbox.forward]] و[[inbox.star]].

يُختار لك آخر رقم كتب عليه العميل إن كنت تعمل عليه، وإلا فرقمك الافتراضي. وإذا كان لك أكثر من رقم، فغيّره من [[inbox.sendFrom]] قبل الإرسال.

إذا كان زميلك يكتب للعميل نفسه، يظهر لك تنبيه حتى لا تردّا معاً.

## ملاحظة داخلية
اختر [[inbox.note]] واكتب. لا يراها العميل أبداً. اكتب @ ثم اسم زميلك ليصله تنبيه.

## محادثة جديدة
تبدأ من ملف العميل أو من صفه في قائمة العملاء:
1. اضغط [[contacts.newChat]].
2. اختر الرقم الذي تراسله منه. ترى حالة كل رقم، وكم بقي له من محادثات جديدة اليوم.
3. اضغط [[newChat.start]]. تُفتح المحادثة فارغة بجانب الصفحة، ولا يُرسل شيء حتى تكتب.

إذا كان له محادثة من قبل فلا تتكرر: تُفتح نفسها، والرقم الجديد ينضم إليها.

يبدؤها المسؤول عن العميل أو المدير، ولمن لديه صلاحية «بدء محادثة مع عميل لم يراسل الشركة». وتُسجَّل في [سجل التدقيق](help:audit-log).

! مراسلة من لم يكتب لكم لها حدود تحمي رقم واتساب QR: عدد محادثات جديدة في اليوم، ومهلة بين كل اثنتين، وعدد رسائل قبل أول رد. يغيّرها المدير من [[nav.settings]] › [[settings.menu.campaigns]]. في واتساب Meta الرسمي يُقبل بعد 24 ساعة من آخر رسالة للعميل قالب معتمد من Meta فقط.

## عميل غير موجود
ابحث بالاسم أو الرقم. إذا لم يظهر، فاضغط [[inbox.addCustomer]] وابدأ المحادثة مباشرة.

## حذف الرسائل
[[inbox.deleteMessages]] يحذف ما تحدده من البرنامج فقط. ويمكن حذف رسائلنا خلال آخر يومين من واتساب العميل أيضاً. يحتاج الموظف صلاحية لذلك.
`,
    },
    en: {
      title: "The messages page and replying to customers", summary: "One chat per customer, replying, who read what and when, and internal notes.", keywords: "new chat start conversation write first one conversation read time sent time delivered who read unread count inbox chat conversation reply unread star note mention delete message",
      body: `
The page has three parts: the list of chats, the open chat and the customer's file. On a phone they show one after another.

![The messages page](inbox)

## One chat per customer
Each customer has one chat, whichever number they wrote to and whoever answered. Under every message you see the number it went through and who sent it. When the owner changes, the new one finds the whole chat and answers from their own number.

If one person is saved as two customers with two phones, [merge them](help:merge-archive-delete) and the chat becomes one.

## Unread
The count is the customer's messages their owner has not read. It goes, for the manager and the employee together, when:
- the owner opens the chat in the program;
- the owner reads it in WhatsApp on their number's phone;
- anyone answers the customer, or chooses [[inbox.markRead]].

A manager opening an employee's chat doesn't change the count, so they still know what wasn't read. If a customer has no owner, the first person to open the chat counts as its reader.

### Marking the chats you choose
1. Choose [[inbox.pickChats]] above the list.
2. Tick the chats you want, or everything shown. Narrow what is shown with the tabs, numbers and search.
3. Choose [[inbox.markRead]] or [[inbox.markUnread]].

### What the customer sees
When a message counts as read in the program, the customer gets the blue ticks within seconds, also after [[inbox.markRead]]. They don't show if read receipts are off in WhatsApp on that number's phone. A manager opening an employee's chat doesn't show them.

## Who sent it, when it arrived, when it was read
Press the time under any message. Sent ones show when they were sent, delivered and read by the customer. Received ones show when they came, who read them and when. Messages older than this update may have no time, and a customer who switched off read receipts in WhatsApp shows no reading time.

## Tabs
- [[inbox.filters.mine]]: customers you own.
- [[inbox.filters.unread]]: not read by the owner, with the number of messages.
- [[inbox.filters.unassigned]]: customers without an owner.
- [[inbox.filters.starred]]: messages you starred.
- [[inbox.filters.groups]]: WhatsApp groups.

## Replying
Type and choose [[inbox.send]]. Every message has options: [[inbox.reply]], [[inbox.forward]] and [[inbox.star]].

The program picks the number the customer last wrote to if you work on it, otherwise your default one. If you have more than one, change it under [[inbox.sendFrom]] before sending.

If a colleague is typing to the same customer, you see a warning so you don't both answer.

## Internal note
Choose [[inbox.note]] and write. The customer never sees it. Type @ and a colleague's name to alert them.

## A new chat
Start it from the customer's file, or from their row in the customers list:
1. Choose [[contacts.newChat]].
2. Pick the number to write from. You see each number's state and how many new chats it has left today.
3. Choose [[newChat.start]]. An empty chat opens beside the page, and nothing is sent until you write.

If they already have a chat it is never repeated: the same one opens, and the new number joins it.

The customer's responsible employee or an admin starts it, with the permission “Start a chat with a customer who hasn't written”. It is kept in the [audit log](help:audit-log).

! Writing to someone who never wrote to you has limits that protect a WhatsApp QR number: new chats a day, a pause between two, and how many messages before a first answer. An admin changes them in [[nav.settings]] › [[settings.menu.campaigns]]. On official WhatsApp, once 24 hours have passed since the customer's last message, only a template approved by Meta is accepted.

## A customer who isn't there
Search by name or number. If nothing shows, choose [[inbox.addCustomer]] and start the chat at once.

## Deleting messages
[[inbox.deleteMessages]] removes what you pick from the program only. Our own messages from the last two days can also be removed from the customer's WhatsApp. Employees need a permission for this.
`,
    },
  },
  {
    slug: "files-and-scheduling", category: "messages", features: ["scheduled"], related: ["inbox", "message-not-sent", "company-settings"],
    ar: {
      title: "الملفات والرسائل الصوتية والجدولة", summary: "حتى 10 ملفات معاً، وتسجيل صوتي، ورسائل تُرسل في وقت تحدده.", keywords: "صورة فيديو تكبير زوم ملء الشاشة تنزيل تسجيل صوت رسالة صوتية فويس بصمة مايك ميكروفون صورة ملف مرفق فيديو pdf جدولة رسالة لاحقا وقت الغاء مجدولة حجم الملف كبير",
      body: `
## الملفات
اضغط [[inbox.attach]] واختر حتى 10 ملفات. حد الملف الواحد 16 ميغابايت. يمكن إزالة أي ملف قبل الإرسال، ويصبح النص تعليقاً على الملف الأول.

### أثناء الإرسال
يظهر الملف في المحادثة فوراً مع نسبة الرفع، وتفرغ خانة الكتابة لترسل غيره. يمكنك فتح محادثة أخرى والرفع مستمر. لا تغلق البرنامج قبل أن يكتمل.
- لإيقاف الرفع اضغط × على الملف.
- إذا انقطع الإنترنت، يُعاد الرفع تلقائياً ولا يصل الملف مرتين.
- إذا لم تُرسل الرسالة، اضغط [[inbox.outbox.retry]] تحتها.

## الصور والفيديو بملء الشاشة
اضغط أي صورة أو فيديو في المحادثة. بعدها:
- للتكبير: زرّا [[inbox.viewer.zoomIn]] و[[inbox.viewer.zoomOut]]، أو عجلة الفأرة، أو إصبعان على الهاتف، أو ضغطتان على الصورة. اسحب الصورة المكبّرة لترى بقيتها.
- للتنقل بين صور المحادثة وفيديوهاتها: السهمان على الشاشة أو لوحة المفاتيح، أو السحب بالإصبع.
- للحفظ على جهازك: [[inbox.viewer.download]].
- للخروج: [[inbox.viewer.close]] أو زر Esc، أو اضغط خارج الصورة.

## رسالة صوتية
1. اضغط الميكروفون بجانب خانة الكتابة، واسمح للمتصفح باستخدامه أول مرة.
2. تكلم، وتظهر المدة أثناء التسجيل. للإلغاء اضغط سلة المهملات.
3. اضغط زر الإيقاف، واستمع قبل الإرسال.
4. اضغط الإرسال. تصل للعميل رسالة صوتية عادية في واتساب، من الرقم المختار في [[inbox.sendFrom]].

أطول تسجيل 10 دقائق. لا تُرسل الرسائل الصوتية عبر البريد. ويحتاج الموظف صلاحية إرسال المرفقات.

## جدولة رسالة
1. اكتب الرسالة.
2. اضغط [[inbox.schedule]] وحدد اليوم والساعة.
3. تظهر في المحادثة بعلامة [[inbox.scheduled]] حتى يحين وقتها.

الرسالة التي تجدولها بنفسك تُرسل في وقتها، حتى خارج دوام الشركة.

## إلغاء المجدولة
اضغط [[inbox.cancelSchedule]] عند الرسالة، أو [[inbox.cancelAll]] لكل المجدول في المحادثة.

## رسائل مجدولة لم أكتبها
هذه رسائل تلقائية من الأتمتة أو المالية أو الـAPI. تنتظر دورها أو بداية الدوام، حمايةً للرقم. لتغيير ذلك راجع [بيانات الشركة والدوام](help:company-settings).
`,
    },
    en: {
      title: "Files, voice messages and scheduling", summary: "Up to 10 files at once, voice recordings, and messages that go at a time you choose.", keywords: "photo video zoom enlarge full screen download voice note record audio microphone attachment photo file video pdf schedule later time cancel scheduled file too large",
      body: `
## Files
Choose [[inbox.attach]] and pick up to 10 files. Each may be up to 16 MB. You can remove any file before sending; your text becomes the caption of the first one.

### While it is being sent
The file shows in the chat at once with how much has uploaded, and the message box is free for the next message. You can open another chat while it uploads. Don't close the program before it finishes.
- To stop an upload, press × on the file.
- If the internet drops, the upload starts again by itself, and the file never arrives twice.
- If a message was not sent, press [[inbox.outbox.retry]] under it.

## Photos and videos on the full screen
Press any photo or video in a chat. Then:
- To zoom: [[inbox.viewer.zoomIn]] and [[inbox.viewer.zoomOut]], the mouse wheel, two fingers on a phone, or two quick presses on the photo. Drag an enlarged photo to see the rest of it.
- To move between the chat's photos and videos: the arrows on the screen or keyboard, or swipe.
- To save to your device: [[inbox.viewer.download]].
- To leave: [[inbox.viewer.close]], the Esc key, or press beside the photo.

## Voice message
1. Press the microphone next to the text box, and allow the browser to use it the first time.
2. Speak; the length shows while recording. To cancel, press the bin.
3. Press stop and listen before sending.
4. Press send. The customer gets an ordinary WhatsApp voice message, from the number chosen under [[inbox.sendFrom]].

A recording can be up to 10 minutes. Voice messages can't be sent by email. Employees need the permission to send attachments.

## Scheduling a message
1. Write the message.
2. Choose [[inbox.schedule]] and set the day and time.
3. It shows in the chat as [[inbox.scheduled]] until its time comes.

A message you schedule yourself goes at its time, even outside company hours.

## Cancelling
Choose [[inbox.cancelSchedule]] on the message, or [[inbox.cancelAll]] for everything scheduled in the chat.

## Scheduled messages I didn't write
These are automatic: from automation, finance or the API. They wait for their turn or for opening time, to protect the number. To change that, see [Company details and hours](help:company-settings).
`,
    },
  },
  {
    slug: "share-and-transfer", category: "messages", features: ["team_inbox"], related: ["who-sees-what", "employees"],
    ar: {
      title: "توزيع العملاء وتحويلهم بين الموظفين", summary: "استلام عميل بلا مسؤول، وتحويل محادثة، ونقل عمل موظف كامل.", keywords: "تحويل نقل اسناد تعيين مسؤول استلام عميل موظف استقال غادر توزيع عملاء",
      body: `
## عملاء بلا مسؤول
يظهرون للمدير في تبويب [[contacts.views.unowned]] من صفحة [[nav.contacts]]. اختر الموظف في السطر نفسه.

لتقليلهم، حدد مسؤولاً افتراضياً من [[nav.settings]] › [[settings.menu.customers]].

## تحويل عميل واحد
من المحادثة اضغط [[inbox.transfer]] واختر الموظف. تنتقل معه بطاقاته المفتوحة، ويصل الموظف تنبيه. التحويل لمدير الشركة.

## إضافة متابع
من ملف العميل افتح [[contacts.profile.manage]]. المتابع يرى ملف العميل وبطاقاته، ولا يصبح مسؤولاً عنه.

## نقل عدة عملاء
حدد العملاء من صفحة [[nav.contacts]]، ثم [[contacts.pick.owner]].

## موظف غادر الشركة
1. افتح صفحته من [[settings.menu.users]].
2. في [[settings.reassign.title]] اختر الزميل واضغط [[settings.reassign.move]]. ينتقل عملاؤه وبطاقاته ومهامه معاً.
3. بعدها أوقف حسابه أو احذفه. رسائله تبقى في السجل باسمه.
`,
    },
    en: {
      title: "Handing out and transferring customers", summary: "Take a customer without an owner, transfer a chat, or move all of an employee's work.", keywords: "transfer assign owner hand over employee left reassign distribute customers",
      body: `
## Customers without an owner
Admins see them in the [[contacts.views.unowned]] tab of the [[nav.contacts]] page. Choose the employee right in the row.

To have fewer of them, set a default owner in [[nav.settings]] › [[settings.menu.customers]].

## Transferring one customer
In the chat choose [[inbox.transfer]] and pick the employee. The customer's open cards go along, and the employee is alerted. Only company admins transfer.

## Adding a follower
In the customer's file open [[contacts.profile.manage]]. A follower sees the customer's file and cards without becoming the owner.

## Moving several customers
Pick them on the [[nav.contacts]] page, then [[contacts.pick.owner]].

## An employee who left
1. Open their page in [[settings.menu.users]].
2. Under [[settings.reassign.title]] choose a colleague, then [[settings.reassign.move]]. Customers, cards and tasks move together.
3. Then switch off or delete the account. Their messages stay in the history under their name.
`,
    },
  },
  {
    slug: "groups", category: "messages", related: ["inbox"],
    ar: {
      title: "مجموعات واتساب", summary: "اقرأ مجموعات أرقامك ورد عليها وأدر أعضاءها.", keywords: "جروب قروب مجموعة قروبات اعضاء مشرف رابط دعوة اضافة عضو",
      body: `
تظهر المجموعات في تبويب [[inbox.filters.groups]]، لكل من يعمل على الرقم. اضغط [[inbox.groupsSync]] إذا أُنشئت مجموعة جديدة ولم تظهر.

## إدارة المجموعة
افتح المجموعة ثم [[inbox.groupPanel.title]]. تستطيع إضافة أعضاء، وإزالتهم، وتعيين مشرفين، وتغيير الاسم، ونسخ رابط الدعوة.

> يجب أن يكون رقم الشركة مشرفاً في المجموعة. إن لم يكن، فتستطيع القراءة والرد فقط.

## ما لا يشمله
المجموعة ليست عميلاً. لا تظهر في صفحة العملاء ولا التقارير، ولا تصلها الحملات أو الأتمتة.
`,
    },
    en: {
      title: "WhatsApp groups", summary: "Read your numbers' groups, reply and manage members.", keywords: "group members admin invite link add member",
      body: `
Groups are in the [[inbox.filters.groups]] tab, for everyone who works on the number. Choose [[inbox.groupsSync]] if a new group doesn't show yet.

## Managing a group
Open the group, then [[inbox.groupPanel.title]]. You can add and remove members, make admins, rename the group and copy its invite link.

> The company's number must be an admin of the group. Otherwise you can only read and reply.

## What it leaves out
A group is not a customer. It isn't on the customers page or in reports, and campaigns and automation never write to it.
`,
    },
  },
  {
    slug: "templates", category: "messages", features: ["templates"], pages: ["/settings/templates"], related: ["inbox", "simple-automation", "flows"],
    ar: {
      title: "قوالب الرسائل", summary: "رسائل جاهزة بمتغيرات تُملأ تلقائياً باسم العميل وبياناته.", keywords: "قالب رد جاهز ردود سريعة متغيرات اسم العميل تلقائي نص جاهز تمبلت",
      body: `
![قوالب الرسائل](templates)

## إنشاء قالب
1. افتح [[nav.settings]] › [[settings.menu.templates]] ثم [[templates.new]].
2. اكتب اسماً وتصنيفاً، ثم النص بالعربية. النص الإنجليزي اختياري.
3. ضع المتغيرات من الأزرار تحت النص، مثل [[variables.contact_name]].
4. أضف صورة أو PDF إن أردت، حتى 10 ميغابايت.
5. راجع [[templates.preview]] ثم احفظ.

## استخدامه
في المحادثة اضغط [[inbox.templates]] واختر. يُملأ باسم العميل وبياناته، وتستطيع تعديله قبل الإرسال.

القوالب تُستخدم أيضاً في الأتمتة، وكبداية لرسالة الحملة.

## العربية والإنجليزية
من لغته الإنجليزية يستلم النص الإنجليزي إن وُجد، وإلا فالعربي.

> إذا كتبت متغيراً غير صحيح، يبقى ظاهراً كما هو في المعاينة. صححه قبل الحفظ.
`,
    },
    en: {
      title: "Message templates", summary: "Ready messages with variables that fill in the customer's name and data.", keywords: "template quick reply canned response variables customer name saved text",
      body: `
![Message templates](templates)

## Creating a template
1. Open [[nav.settings]] › [[settings.menu.templates]], then [[templates.new]].
2. Give it a name and a category, then write the Arabic text. English is optional.
3. Insert variables from the buttons under the text, such as [[variables.contact_name]].
4. Add a picture or PDF if you like, up to 10 MB.
5. Check the [[templates.preview]] and save.

## Using it
In a chat choose [[inbox.templates]] and pick one. It fills in the customer's name and data, and you can edit it before sending.

Automation uses templates too, and a campaign's message can start from one.

## Arabic and English
A customer whose language is English gets the English text if there is one, otherwise the Arabic.

> A mistyped variable stays visible as it is in the preview. Fix it before saving.
`,
    },
  },
  {
    slug: "avoid-ban", category: "messages", related: ["campaigns", "link-number"],
    ar: {
      title: "حماية رقمك واستمرارية الإرسال", summary: "ما الذي يسبب الحظر، وكيف تقلل خطره.", keywords: "حظر باند ban محظور تقييد سبام ارسال جماعي حماية الرقم واتساب رسمي معتمد ميتا api",
      body: `
الربط بالأجهزة المرتبطة ليس خدمة رسمية من واتساب. الاستخدام العادي قليل الخطر، والإرسال الجماعي هو السبب الأول للحظر.

## افعل
- راسل من كتب لك أولاً أو وافق على رسائلك.
- خصص رقماً للحملات، ولا ترسلها من أرقام المبيعات اليومية.
- ابدأ بأعداد صغيرة، وأبقِ الفواصل والحد اليومي كما هي.
- اذكر في الرسالة كيف يوقفها العميل، مثل كتابة «إلغاء».

## تجنّب
- قائمة أرقام اشتريتها أو جمعتها.
- إرسال النص نفسه لمئات العملاء من رقم جديد.
- رقماً حديث التفعيل في واتساب. استخدمه عادياً أسابيع قبل الحملات.

## كيف يساعدك البرنامج
- يرسل الرسائل الآلية ببطء وبفواصل عشوائية.
- لا يرسل لمن فعّل عدم الإزعاج أو كتب كلمة الإيقاف.
- يطبق حداً يومياً لكل رقم في الحملات.

## واتساب المعتمد: قريباً
نعمل على إتاحة الربط عبر واتساب للأعمال المعتمد من Meta، بمتطلباته ورسومه الخاصة، لمن يحتاج إرسالاً رسمياً وحملات كبيرة. إذا كان يهمك، فراسل فريقنا ليرشدك إلى الأنسب لحجم إرسالك.

! هذه الإجراءات تقلل الخطر ولا تلغيه. إذا قُيّد الرقم، فأوقف الحملات فوراً واتبع ما يظهر في واتساب على الهاتف.
`,
    },
    en: {
      title: "Protect your number and keep sending", summary: "What causes bans and how to lower the risk.", keywords: "ban banned blocked restricted spam bulk sending protect number official whatsapp meta",
      body: `
Linking through linked devices is not an official WhatsApp service. Ordinary use carries little risk; bulk sending is the main cause of bans.

## Do
- Write to people who wrote to you first or agreed to hear from you.
- Keep a separate number for campaigns instead of your daily sales numbers.
- Start small, and leave the gaps and daily limit as they are.
- Tell people how to stop the messages, for example by writing "stop".

## Avoid
- A list of numbers you bought or collected.
- The same text to hundreds of customers from a new number.
- A number just activated on WhatsApp. Use it normally for some weeks before campaigns.

## How the program helps
- Automatic messages go out slowly, with random gaps.
- It never writes to customers with do not disturb, or who wrote a stop word.
- Campaigns have a daily limit per number.

## Official WhatsApp: coming soon
We are working on linking through Meta's official WhatsApp Business, which has its own requirements and fees, for those who need official sending and large campaigns. If it interests you, write to our team and they will advise what suits your volume.

! These lower the risk; they don't remove it. If a number is restricted, stop campaigns at once and follow what WhatsApp shows on the phone.
`,
    },
  },
];
