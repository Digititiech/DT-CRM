import type { SitePage } from "@/lib/seo-paths";

/** The words of the sales site's other pages. Same rule as content.ts: only what the program does today. */
type Section = { h: string; p: string; points: string[]; shot?: { name: string; w: number; h: number; m: [number, number]; alt: string }; link?: { href: string; text: string } };
type Page = { nav: string; meta: { title: string; description: string }; h1: string; p: string; ask: string; more: string; sections: Section[]; same: { h: string; points: string[] }; faq: { h: string; items: { q: string; a: string }[] } };

const none = { h: "", points: [] as string[] };
const noFaq = { h: "", items: [] as { q: string; a: string }[] };

export const PAGES: Record<"ar" | "en", Record<SitePage, Page>> = {
  ar: {
    "/pricing": {
      nav: "الباقات",
      meta: { title: "باقات وأسعار نظام CRM واتساب للشركات", description: "قارن بين الباقات الأساسية والاحترافية والكاملة: عدد أرقام واتساب والموظفين، والأتمتة والحملات والفواتير والربط بالبرامج الأخرى. واطلب الباقة التي تناسب شركتك." },
      h1: "اختر الباقة بعدد أرقامك وموظفيك",
      p: "الفرق بين الباقات في الأرقام والموظفين والأدوات. وإذا ترددت بين اثنتين، فاكتب لنا كيف يعمل فريقك ونقترح عليك.",
      ask: "اطلب الاشتراك", more: "تفاصيل الباقات وأسئلة الاشتراك",
      sections: [],
      same: {
        h: "في كل باقة",
        points: ["بيانات شركتك معزولة عن غيرها، ولها نسخة احتياطية كل يوم.", "كل موظف يرى عملاءه، والمدير يرى الجميع.", "البرنامج بالعربية والإنجليزية، على الجوال والكمبيوتر.", "نساعدك في ربط أول رقم واتساب."],
      },
      faq: {
        h: "قبل أن تشترك",
        items: [
          { q: "كيف أدفع؟", a: "لا يوجد دفع إلكتروني في الموقع حالياً. ترسل طلبك، ونتفق معك على واتساب على الباقة وطريقة الدفع، ثم نفتح حساب شركتك." },
          { q: "هل أستطيع تغيير الباقة لاحقاً؟", a: "نعم. وإذا انتقلت إلى باقة أصغر، فبيانات الميزة التي أُغلقت تبقى محفوظة وتعود إذا رجعت إليها." },
          { q: "زاد عدد الموظفين أو الأرقام، ماذا أفعل؟", a: "راسلنا لنضيف موظفاً أو رقماً فوق باقتك، أو ننقلك إلى باقة أكبر إذا كانت أنسب." },
          { q: "أي باقة أختار إذا كنت أصدر فواتير؟", a: "انظر إلى سطر «عروض الأسعار والفواتير» في المقارنة أعلاه، واختر أصغر باقة فيها هذا السطر ويكفيك عدد موظفيها." },
        ],
      },
    },
    "/features": {
      nav: "المزايا",
      meta: { title: "مزايا نظام CRM واتساب: صندوق مشترك وطلبات وفواتير", description: "صندوق واحد لكل أرقام واتساب، وبطاقات للطلبات والشكاوى بمراحل، وعروض أسعار تُوقَّع من الجوال، وحملات وأتمتة وتقارير، وصلاحيات تحدد ما يراه كل موظف." },
      h1: "ماذا يفعل البرنامج من أول رسالة حتى الفاتورة",
      p: "هذه أدوات البرنامج كما يستخدمها الفريق كل يوم. بعضها في باقات دون غيرها، والمقارنة في صفحة الباقات.",
      ask: "اطلب الاشتراك", more: "كل المزايا بالتفصيل",
      sections: [
        { h: "صندوق رسائل مشترك", p: "محادثة واحدة لكل عميل، مهما كان الرقم الذي كتب عليه أو الموظف الذي رد.", points: ["ملاحظات داخلية يراها الفريق ولا يراها العميل", "رسائل صوتية وصور وملفات، حتى 10 ملفات معاً", "قوالب جاهزة تُملأ باسم العميل وبياناته", "رسائل تُرسل في وقت تحدده"], shot: { name: "inbox", w: 1160, h: 760, m: [390, 692], alt: "صندوق الرسائل وفيه محادثة عميلة وملاحظة داخلية بين موظفين" }, link: { href: "/help/inbox", text: "كيف تعمل صفحة الرسائل" } },
        { h: "بطاقات للطلبات والشكاوى", p: "كل طلب بطاقة لها مسؤول ومرحلة ومبلغ. أنت تسمّي المراحل وتختار الحقول.", points: ["لوحة تسحب فيها البطاقة من مرحلة إلى أخرى", "سبب مكتوب عند إغلاق البطاقة الخاسرة", "مهام بموعد وتذكير، لك أو لزميلك", "نماذج يعبئها العميل من رابط، فتفتح بطاقة وحدها"], shot: { name: "board", w: 1160, h: 700, m: [390, 442], alt: "لوحة الطلبات وبطاقاتها موزعة على المراحل" }, link: { href: "/help/cards", text: "البطاقات ولوحة سير العمل" } },
        { h: "عروض أسعار وفواتير", p: "يصل العرض رابطاً على واتساب، فيقبله العميل من جواله، ثم تحوّله إلى فاتورة بالبنود نفسها.", points: ["فواتير ضريبية بأرقام متسلسلة وسندات قبض", "سندات تسليم على دفعة أو دفعات", "مصروفات بصورة الإيصال، وربح كل فاتورة", "تقرير بالمبالغ المتأخرة ومن عليه، وملخص للضريبة"], shot: { name: "quote", w: 818, h: 797, m: [410, 372], alt: "عرض سعر عليه توقيع العميلة" }, link: { href: "/help/quotes", text: "من عرض السعر إلى الفاتورة" } },
        { h: "أتمتة بكلامك أنت", p: "تحدد ما يحدث ومتى، وتكتب نص كل رسالة بنفسك.", points: ["قاعدة بسيطة: عند حدث معيّن، إذا تحقق شرط، نفّذ", "مسارات من عدة خطوات، تنتظر وتتفرع وتعمل في موعد", "طلب تقييم بعد التسليم، وتنبيه المدير إذا كان منخفضاً", "زر واحد يوقف كل المسارات"], link: { href: "/help/flows", text: "الأتمتة المتقدمة" } },
        { h: "حملات تُرسل على مهل", p: "رسالة لعملاء تختارهم بوسم أو قائمة أو آخر نشاط، مع صورة أو فيديو أو PDF.", points: ["إرسال على دفعات، بينها وقت انتظار", "حد يومي لكل رقم، وأيام وساعات تحددها", "لا تصل من طلب الإيقاف", "ربط الأرقام برمز QR ليس خدمة رسمية من واتساب، والإرسال الجماعي قد يقيّد الرقم"], link: { href: "/help/avoid-ban", text: "كيف تحمي رقمك" } },
        { h: "تقارير عن الفريق والعملاء", p: "تُحسب من المحادثات والبطاقات نفسها، ولا يعبئها أحد.", points: ["كم ينتظر العميل أول رد", "رسائل كل موظف وسرعة رده ومهامه", "الطلبات الناجحة والخاسرة وأسبابها", "مقارنة بالفترة السابقة، وتنزيل الأرقام"], shot: { name: "team", w: 1160, h: 640, m: [390, 516], alt: "تقرير الفريق وفيه رسائل كل موظف وسرعة رده" }, link: { href: "/help/reports", text: "التقارير وكيف تُحسب" } },
        { h: "صلاحيات وسجل", p: "تحدد لكل موظف ما يراه وما يغيّره، ميزة ميزة.", points: ["الموظف لا يجد عملاء زميله حتى في البحث", "نقل عمل موظف كامل إلى زميله من صفحة واحدة", "سجل بمن فعل ماذا ومتى، لا يُعدَّل", "تحقق بخطوتين عند الدخول"], link: { href: "/help/who-sees-what", text: "من يرى ماذا" } },
      ],
      same: none, faq: noFaq,
    },
    "/integrations": {
      nav: "التكاملات",
      meta: { title: "ربط CRM واتساب بموقعك وبرامجك: API وWebhooks وZapier", description: "اربط أرقام واتساب الحالية برمز QR، وضع نموذجاً في موقعك، وأرسل الأحداث إلى Zapier وMake وn8n عبر Webhooks، أو اربط نظامك بواجهة API موثّقة." },
      h1: "اربط واتساب وموقعك وبرامجك",
      p: "كل ما في هذه الصفحة يعمل اليوم، وWebhooks وواجهة API في الباقات التي تشمل «الربط بالبرامج الأخرى». وإذا كان برنامجك غير مذكور، فاكتب لنا اسمه في آخر الصفحة.",
      ask: "اسألنا عن ربط", more: "ما الذي يمكن ربطه",
      sections: [
        { h: "أرقام واتساب الحالية", p: "تمسح رمز QR من جوالك كما تفعل مع واتساب ويب، ويبقى واتساب على الجوال.", points: ["عدة أرقام في صندوق واحد", "تحدد من يعمل على كل رقم", "تنبيه إذا انقطع رقم", "هذا الربط ليس خدمة رسمية من واتساب"], link: { href: "/help/link-number", text: "خطوات ربط الرقم" } },
        { h: "نموذج في موقعك", p: "تبني النموذج في البرنامج، ثم تنسخ كود التضمين إلى موقعك. لا تحتاج مبرمجاً.", points: ["يُضاف الرد إلى العميل نفسه إذا كان مسجلاً", "تُفتح بطاقة وتُسند إلى مسؤول", "أو أرسل رابط النموذج على واتساب"], link: { href: "/help/forms", text: "النماذج وكود التضمين" } },
        { h: "Zapier وMake وn8n", p: "يرسل البرنامج الحدث إلى الرابط الذي تعطيه إياه المنصة، فتكمل هي مع برامجك الأخرى.", points: ["عميل جديد، أو رسالة، أو بطاقة، أو نموذج", "ويمكنها إضافة العملاء والبطاقات عبر واجهة API"], link: { href: "/help/integrations", text: "أي طريقة ربط تناسبك" } },
        { h: "Webhooks لأنظمتك", p: "يصل الحدث إلى نظامك لحظة وقوعه.", points: ["كل طلب موقّع، لتتأكد أنه منا", "إعادة المحاولة 6 مرات إذا لم يرد نظامك", "سجل إرسال يبقى 30 يوماً"], link: { href: "/help/webhooks", text: "إعداد Webhooks" } },
        { h: "واجهة API", p: "لمبرمجك: إضافة العملاء والبطاقات وقراءتها، وإرسال الرسائل، وإنشاء النماذج.", points: ["مفتاح لكل نظام بصلاحيات تختارها", "مرجع كامل بالأمثلة، مفتوح دون تسجيل دخول"], link: { href: "/developers", text: "مرجع المطوّرين" } },
        { h: "بريد الشركة وملفات Excel", p: "تصل الدعوات والتنبيهات من بريد شركتك، عبر Gmail أو SMTP. وتستورد عملاءك من Excel بصيغة CSV.", points: ["حتى 20,000 عميل في الملف الواحد", "العميل المسجل لا يتكرر", "ننقل من GoHighLevel العملاء والفرص والمحادثات"], link: { href: "/help/import-customers", text: "استيراد العملاء" } },
      ],
      same: none, faq: noFaq,
    },
  },
  en: {
    "/pricing": {
      nav: "Packages",
      meta: { title: "WhatsApp CRM pricing and packages for companies", description: "Compare the Basic, Professional and Complete packages: WhatsApp numbers, employees, automation, campaigns, invoices and connections to other programs. Then request the one that fits." },
      h1: "Choose by how many numbers and employees you have",
      p: "The packages differ in numbers, employees and tools. If you're between two, tell us how your team works and we'll suggest one.",
      ask: "Request a subscription", more: "Package details and subscription questions",
      sections: [],
      same: {
        h: "In every package",
        points: ["Your company's data is kept apart from others' and backed up every day.", "Employees see their own customers; the manager sees everyone's.", "Arabic and English, on phones and computers.", "We help you link your first WhatsApp number."],
      },
      faq: {
        h: "Before you subscribe",
        items: [
          { q: "How do I pay?", a: "There is no online payment on the site for now. Send your request, we agree with you on WhatsApp on the package and how to pay, then we open your company's account." },
          { q: "Can I change package later?", a: "Yes. If you move to a smaller one, the data of a tool that was switched off is kept, and returns if you go back." },
          { q: "What if we add employees or numbers?", a: "Message us and we'll add an employee or a number on top of your package, or move you to a bigger one if that suits you better." },
          { q: "Which package do I need to issue invoices?", a: "Look at the “Quotes and invoices” row in the comparison above, and take the smallest package that has it and covers your employees." },
        ],
      },
    },
    "/features": {
      nav: "Features",
      meta: { title: "WhatsApp CRM features: shared inbox, requests and invoices", description: "One inbox for all your WhatsApp numbers, cards for requests and complaints, quotes signed on a phone, campaigns, automation and reports, with control over what each employee sees." },
      h1: "What the program does, from first message to invoice",
      p: "These are the tools as a team uses them every day. Some come with certain packages only; the packages page compares them.",
      ask: "Request a subscription", more: "Every feature in detail",
      sections: [
        { h: "A shared inbox", p: "One chat per customer, whichever number they wrote to and whoever replied.", points: ["Internal notes the team sees and the customer doesn't", "Voice messages, photos and files, up to 10 at once", "Ready templates filled with the customer's name and data", "Messages that go at a time you choose"], shot: { name: "inbox", w: 1160, h: 760, m: [390, 692], alt: "The inbox with a customer's chat and an internal note between two employees" }, link: { href: "/help/inbox", text: "How the messages page works" } },
        { h: "Cards for requests and complaints", p: "Each request is a card with an owner, a stage and an amount. You name the stages and choose the fields.", points: ["A board where you drag cards from stage to stage", "A written reason when a card is lost", "Tasks with a due time and a reminder, for you or a colleague", "Forms customers fill in from a link, which open a card by themselves"], shot: { name: "board", w: 1160, h: 700, m: [390, 442], alt: "The request board with cards spread over its stages" }, link: { href: "/help/cards", text: "Cards and the workflow board" } },
        { h: "Quotes and invoices", p: "The quote arrives as a WhatsApp link, the customer accepts on their phone, and you turn it into an invoice with the same lines.", points: ["Numbered tax invoices and payment receipts", "Delivery notes, at once or in parts", "Expenses with a photo of the receipt, and the profit on each invoice", "A report of late amounts and who owes them, and a VAT summary"], shot: { name: "quote", w: 818, h: 797, m: [410, 372], alt: "A quote with the customer's signature" }, link: { href: "/help/quotes", text: "From quote to invoice" } },
        { h: "Automation in your words", p: "You decide what happens and when, and you write every message yourself.", points: ["A simple rule: when this happens, if that is true, do this", "Flows of several steps that wait, branch and run on a schedule", "A rating request after delivery, and an alert to the manager on a low score", "One button that pauses every flow"], link: { href: "/help/flows", text: "Advanced automation" } },
        { h: "Campaigns sent slowly", p: "One message to customers you choose by tag, list or last activity, with a photo, video or PDF.", points: ["Sent in batches, with a wait between them", "A daily limit per number, on the days and hours you set", "Never sent to anyone who asked to stop", "Linking numbers by QR code is not an official WhatsApp service, and bulk sending can get a number restricted"], link: { href: "/help/avoid-ban", text: "How to protect your number" } },
        { h: "Reports on the team and customers", p: "Worked out from the chats and cards themselves; nobody fills them in.", points: ["How long a customer waits for the first reply", "Each employee's messages, reply speed and tasks", "Requests won and lost, and why", "Comparison with the period before, and a download"], shot: { name: "team", w: 1160, h: 640, m: [390, 516], alt: "The team report with each employee's messages and reply speed" }, link: { href: "/help/reports", text: "Reports and how they're worked out" } },
        { h: "Permissions and a log", p: "You set what each employee sees and changes, feature by feature.", points: ["Employees can't find a colleague's customers, even in search", "Move all of an employee's work to a colleague from one page", "A log of who did what and when, which can't be edited", "Two-step verification at sign-in"], link: { href: "/help/who-sees-what", text: "Who sees what" } },
      ],
      same: none, faq: noFaq,
    },
    "/integrations": {
      nav: "Integrations",
      meta: { title: "WhatsApp CRM integrations: API, webhooks, Zapier and your site", description: "Link your current WhatsApp numbers by QR code, put a form on your website, send events to Zapier, Make and n8n through webhooks, or connect your own system with a documented API." },
      h1: "Connect WhatsApp, your website and your programs",
      p: "Everything on this page works today; webhooks and the API come with the packages that include “Connecting other programs”. If your program isn't here, write its name to us at the end of the page.",
      ask: "Ask about a connection", more: "What you can connect",
      sections: [
        { h: "Your current WhatsApp numbers", p: "Scan a QR code from your phone, as you do with WhatsApp Web. WhatsApp stays on the phone.", points: ["Several numbers in one inbox", "You choose who works on each number", "An alert if a number disconnects", "This link is not an official WhatsApp service"], link: { href: "/help/link-number", text: "Steps to link a number" } },
        { h: "A form on your website", p: "Build the form in the program, then copy its embed code to your site. No developer needed.", points: ["The answer joins the same customer if they're already registered", "A card opens and goes to someone responsible", "Or send the form's link on WhatsApp"], link: { href: "/help/forms", text: "Forms and the embed code" } },
        { h: "Zapier, Make and n8n", p: "The program sends each event to the address the platform gives you, and it carries on with your other programs.", points: ["A new customer, message, card or form", "They can also add customers and cards through the API"], link: { href: "/help/integrations", text: "Which way of connecting suits you" } },
        { h: "Webhooks for your systems", p: "The event reaches your system the moment it happens.", points: ["Every request is signed, so you can check it came from us", "Tried 6 times if your system doesn't answer", "A sending log kept for 30 days"], link: { href: "/help/webhooks", text: "Setting up webhooks" } },
        { h: "An API", p: "For your developer: add and read customers and cards, send messages and create forms.", points: ["A key for each system, with the permissions you choose", "A full reference with examples, open without signing in"], link: { href: "/developers", text: "Developer reference" } },
        { h: "Company mail and Excel files", p: "Invitations and alerts go out from your company's mail, through Gmail or SMTP. Customers come in from Excel as a CSV file.", points: ["Up to 20,000 customers in one file", "A registered customer isn't repeated", "We move customers, opportunities and chats from GoHighLevel"], link: { href: "/help/import-customers", text: "Importing customers" } },
      ],
      same: none, faq: noFaq,
    },
  },
};
