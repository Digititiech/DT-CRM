/**
 * The sales page's words. The page is one conversation: a customer nobody answered, followed until the
 * invoice is paid. Say only what the program does today, and never "on your own server" (owner).
 */
/** Screens of the demo account: a wide one, and a phone one (name-m) with its own size. */
type Shot = { name: string; w: number; h: number; m: [number, number]; alt: string; tall?: boolean };
export type Step =
  | { day: string }
  | { from: "customer" | "office"; who: string; time: string; text: string; auto?: string }
  | { h: string; p: string; shot?: Shot };

type Words = {
  meta: { title: string; description: string };
  nav: { plans: string; questions: string; help: string; signIn: string; ask: string; lang: string };
  hero: { missed: string; time: string; seen: string; h1: string; p: string; ask: string; follow: string };
  story: Step[];
  sees: { h: string; p: string; pick: string; people: [string, string, string]; roles: [string, string, string]; count: string; owner: string; none: string; rows: { name: string; text: string; time: string; owner: 0 | 1 }[] };
  faq: { h: string; items: { q: string; a: string; link?: { href: string; text: string } }[] };
  plans: { h: string; p: string; price: string; month: string; year: string; onAsk: string; noPrice: string; users: string; numbers: string; more: string; extra: string; noLimit: string; until: string; yes: string; no: string; vat: string; choose: string; all: string; rows: { key: string; label: string }[] };
  form: { h: string; p: string; company: string; name: string; phone: string; users: string; numbers: string; plan: string; unsure: string; note: string; notePh: string; send: string; sending: string; done: string; doneP: string; phoneBad: string; failed: string; many: string; direct: string; privacy: string; privacyLink: string };
  foot: { help: string; rights: string; site: string; home: string };
};

const shot = (name: string, w: number, h: number, m: [number, number], alt: string, tall?: boolean): Shot => ({ name, w, h, m, alt, tall });

export const SITE: Record<"ar" | "en", Words> = {
  ar: {
    meta: { title: "نظام CRM واتساب للشركات: كل رسالة لها موظف مسؤول", description: "برنامج يجمع أرقام واتساب شركتك في صندوق واحد، ويحوّل كل طلب إلى بطاقة لها مسؤول ومرحلة، ثم عرض سعر وفاتورة. بالعربية، لشركات الإمارات وعُمان والخليج." },
    nav: { plans: "الباقات", questions: "أسئلة", help: "مركز المساعدة", signIn: "دخول", ask: "اطلب الاشتراك", lang: "English" },
    hero: {
      missed: "السلام عليكم، كلمتكم أمس على رقم ثانٍ، ولا أحد ردّ عليّ",
      time: "9:14 ص",
      seen: "وصلت رسالتها إلى ثلاثة موظفين، وظنّ كل واحد أن زميله سيرد.",
      h1: "نظام CRM لواتساب الشركات، لكل رسالة فيه موظف مسؤول عنها",
      p: "نجمع أرقام واتساب شركتك في مكان واحد، ونتابع الطلب من أول رسالة حتى الفاتورة.",
      ask: "اطلب الاشتراك",
      follow: "تابع ما حدث مع مريم",
    },
    story: [
      { day: "الاثنين صباحاً" },
      { from: "office", who: "خالد", time: "9:16", text: "وعليكم السلام مريم، حقك علينا. أنا خالد، وطلبك معي من الآن." },
      { h: "كل أرقام الشركة تصل إلى صندوق واحد", p: "كتبت مريم على رقم المبيعات الأول أو الثاني، لا فرق. تظهر المحادثة عند خالد لأنه مسؤول عنها، وعند المدير لأنه يرى الجميع. ويسأل خالد زميلته في ملاحظة صفراء لا تراها العميلة.", shot: shot("inbox", 1160, 760, [390, 692], "محادثة واتساب في صندوق الرسائل، وفيها ملاحظة داخلية من خالد إلى زميلته") },
      { from: "customer", who: "مريم", time: "9:18", text: "نجهّز فرعاً جديداً، ونحتاج 12 مكتباً مع كراسيها" },
      { h: "الطلب يصبح بطاقة، فلا يضيع بين الرسائل", p: "لكل بطاقة مرحلة ومسؤول ومبلغ. البطاقة التي تُركت أياماً بلا متابعة تنبّهك بلونها، والتي خسرتها تُغلق بسبب مكتوب، فتعرف لماذا يرحل العملاء.", shot: shot("board", 1160, 700, [390, 442], "لوحة سير العمل وفيها بطاقات الطلبات موزعة على المراحل") },
      { from: "office", who: "خالد", time: "11:02", text: "هذا عرض السعر، ومعه التوصيل والتركيب" },
      { from: "customer", who: "مريم", time: "11:20", text: "وقّعت عليه الآن. متى يوصل؟" },
      { h: "عرض السعر يُوقَّع من الجوال، ثم يصبح فاتورة", p: "فتحت مريم الرابط ووقّعت بإصبعها. حوّله خالد إلى فاتورة ضريبية برقم متسلسل، وسجّل الدفعة فصدر سندها. والمصروفات وضريبة القيمة المضافة وربح كل عملية في المكان نفسه.", shot: shot("quote", 818, 797, [410, 372], "عرض سعر قبلته العميلة وعليه توقيعها", true) },
      { day: "الخميس، بعد التسليم" },
      { from: "office", who: "نخبة المكاتب", time: "4:30", text: "مريم، كيف كانت تجربتك معنا من 1 إلى 5؟", auto: "رسالة آلية" },
      { from: "customer", who: "مريم", time: "4:41", text: "5، وشكراً لخالد" },
      { h: "الأتمتة تتابع عنك، والكلام كلامك", p: "اختارت الشركة أن يصل هذا السؤال بعد التسليم. وبالطريقة نفسها تبني تذكيراً قبل الموعد، أو مهمة عند تغيّر المرحلة، أو تنبيهاً للمدير عند تقييم منخفض. لا يرسل البرنامج جملة لم تكتبها أنت." },
      { day: "نهاية الشهر" },
      { h: "المدير يعرف من يرد ومن يتأخر", p: "كم رسالة أرسل كل موظف، وبعد كم دقيقة يرد عادةً، وكم طلباً أغلق. الأرقام من المحادثات نفسها، ولا أحد يعبئ تقريراً.", shot: shot("team", 1160, 640, [390, 516], "تقرير أداء الفريق: رسائل كل موظف وسرعة رده وبطاقاته") },
    ],
    sees: {
      h: "من يرى ماذا؟",
      p: "موظف المبيعات لا يرى عملاء زميله، ولا يجدهم في البحث. القاعدة مطبقة في قاعدة البيانات نفسها، وليست زراً مخفياً في الشاشة. اختر شخصاً لترى صندوقه.",
      pick: "افتح الصندوق بحساب", people: ["خالد", "ريم", "سالم"], roles: ["مبيعات", "مبيعات", "المدير"], count: "{n} من 6 محادثات", owner: "المسؤول: {name}", none: "",
      rows: [
        { name: "مريم الكعبي", text: "وقّعت عليه الآن. متى يوصل؟", time: "11:20", owner: 0 },
        { name: "سعيد العامري", text: "أرسل لي صور الطاولة البيضاء", time: "10:52", owner: 1 },
        { name: "هند الحوسني", text: "هل عندكم توصيل للعين؟", time: "10:31", owner: 0 },
        { name: "راشد الشامسي", text: "السعر مناسب، نعتمد", time: "9:47", owner: 1 },
        { name: "دانة الزعابي", text: "أحتاج فاتورة باسم الشركة", time: "9:20", owner: 1 },
        { name: "عمر البلوشي", text: "موعدنا غداً الساعة 11؟", time: "8:58", owner: 0 },
      ],
    },
    faq: {
      h: "ما يسألنا عنه أصحاب الشركات",
      items: [
        { q: "هل أحتاج رقماً جديداً أو موافقة من Meta؟", a: "لا. تربط رقمك الحالي بمسح رمز QR من جوالك، كما تربط واتساب ويب. يبقى واتساب على جوالك، وتعمل عليه وعلى البرنامج معاً." },
        { q: "هل يمكن أن يُقيَّد رقمي؟", a: "الربط بهذه الطريقة ليس خدمة رسمية من واتساب. الاستخدام اليومي العادي قليل الخطر، والإرسال الجماعي لمن لم يراسلك هو السبب الأول للتقييد. لذلك يرسل البرنامج الحملات ببطء، وبحد يومي لكل رقم، ويتوقف عمّن طلب الإيقاف.", link: { href: "/help/avoid-ban", text: "كيف تحمي رقمك" } },
        { q: "ماذا يحدث إذا ترك موظف الشركة؟", a: "تنقل عملاءه وبطاقاته ومهامه إلى زميله من صفحة واحدة. المحادثات محفوظة عند الشركة، وليست في جواله وحده." },
        { q: "هل أستطيع نقل عملائي من نظامي الحالي؟", a: "نعم. تستورد العملاء من ملف Excel أو CSV، وننقل من GoHighLevel العملاء والفرص والمحادثات." },
        { q: "هل يعمل على الجوال؟", a: "نعم. يعمل من المتصفح على الجوال والكمبيوتر، وتضيفه إلى الشاشة الرئيسية فيعمل كتطبيق وتصلك إشعاراته." },
        { q: "كيف يبدأ الاشتراك؟", a: "تكتب طلبك في آخر هذه الصفحة. نتواصل معك على واتساب، نتفق على الباقة، ثم ننشئ حساب شركتك ونساعدك في ربط أول رقم. لا يوجد دفع إلكتروني في الموقع حالياً." },
        { q: "هل بيانات شركتي منفصلة عن غيرها؟", a: "نعم. لكل شركة بياناتها المعزولة، ونأخذ نسخة احتياطية كل يوم. وكل دخول لفريق الدعم إلى حسابك يُسجَّل." },
      ],
    },
    plans: {
      h: "الباقات", p: "تختلف في عدد الأرقام والموظفين وفي الأدوات. اكتب لنا ما تحتاجه، ونقترح عليك الأنسب.",
      price: "السعر", month: "شهرياً", year: "سنوياً", onAsk: "نحدده مع طلبك", noPrice: "ونرسل لك السعر مع ردّنا.", users: "الموظفون", numbers: "أرقام واتساب", more: "الزيادة", extra: "رقم {n}، موظف {u}", noLimit: "بلا حد", until: "حتى {d}", yes: "نعم", no: "لا", vat: "الأسعار قبل ضريبة القيمة المضافة.", choose: "اطلب {name}", all: "مقارنة الباقات",
      rows: [
        { key: "inbox", label: "صندوق الرسائل المشترك" }, { key: "work", label: "البطاقات وسير العمل" }, { key: "forms", label: "النماذج والمهام" }, { key: "scheduled", label: "الرسائل المجدولة" },
        { key: "automations", label: "الأتمتة" }, { key: "finance", label: "عروض الأسعار والفواتير" }, { key: "campaigns", label: "الحملات" }, { key: "reports", label: "التقارير" }, { key: "api", label: "الربط بالبرامج الأخرى" },
      ],
    },
    form: {
      h: "اكتب لنا، كما كتبت مريم", p: "سيتابع طلبك شخص واحد، وستعرف اسمه من أول رد.",
      company: "اسم الشركة", name: "اسمك", phone: "رقم واتساب", users: "عدد الموظفين", numbers: "عدد أرقام واتساب", plan: "الباقة", unsure: "لم أقرر بعد", note: "ماذا تريد أن يحل البرنامج؟", notePh: "مثال: عندنا ثلاثة أرقام، وتضيع علينا الطلبات بينها",
      send: "أرسل الطلب", sending: "جارٍ الإرسال…", done: "وصلنا طلبك يا {name}", doneP: "سنراسلك على واتساب على الرقم الذي كتبته.", phoneBad: "الرقم غير صحيح. اكتبه مع مفتاح الدولة، مثل ‎+971 50 123 4567", failed: "لم يصل الطلب. حاول مرة أخرى، أو راسلنا على واتساب.", many: "وصلتنا عدة طلبات من جهازك. راسلنا على واتساب لنكمل معك.", direct: "أو راسلنا الآن على واتساب", privacy: "نستخدم بياناتك للرد على طلبك فقط.", privacyLink: "سياسة الخصوصية",
    },
    foot: { help: "اقرأ أيضاً", rights: "", site: "الموقع", home: "الرئيسية" },
  },
  en: {
    meta: { title: "WhatsApp CRM for companies: every message has an owner", description: "Bring your company's WhatsApp numbers into one inbox, turn each request into a card with an owner and a stage, then a quote and an invoice. Arabic and English, for the UAE, Oman and the Gulf." },
    nav: { plans: "Packages", questions: "Questions", help: "Help center", signIn: "Sign in", ask: "Request a subscription", lang: "العربية" },
    hero: {
      missed: "Hello, I messaged your other number yesterday and nobody replied",
      time: "9:14 AM",
      seen: "Three employees saw her message. Each one thought a colleague would answer.",
      h1: "The WhatsApp CRM where every message has someone responsible for it",
      p: "We bring your company's WhatsApp numbers into one place and follow each request from the first message to the invoice.",
      ask: "Request a subscription",
      follow: "See what happened with Mariam",
    },
    story: [
      { day: "Monday morning" },
      { from: "office", who: "Khalid", time: "9:16", text: "Hello Mariam, we owe you an apology. I'm Khalid, and your request is with me now." },
      { h: "All the company's numbers arrive in one inbox", p: "It makes no difference which sales number Mariam wrote to. The chat opens for Khalid because he is responsible for it, and for the manager, who sees everyone's. Khalid asks a colleague in a yellow note the customer never sees.", shot: shot("inbox", 1160, 760, [390, 692], "A WhatsApp chat in the shared inbox with an internal note from Khalid to a colleague") },
      { from: "customer", who: "Mariam", time: "9:18", text: "We're opening a new branch and need 12 desks with chairs" },
      { h: "The request becomes a card, so it can't get lost", p: "Each card has a stage, an owner and an amount. A card left for days without follow-up changes colour, and a lost one is closed with a written reason, so you learn why customers leave.", shot: shot("board", 1160, 700, [390, 442], "The workflow board with request cards spread over its stages") },
      { from: "office", who: "Khalid", time: "11:02", text: "Here is your quote, with delivery and assembly" },
      { from: "customer", who: "Mariam", time: "11:20", text: "I've just signed it. When does it arrive?" },
      { h: "Quotes are signed on a phone, then become invoices", p: "Mariam opened the link and signed with her finger. Khalid turned it into a numbered tax invoice and recorded the payment, which issued its receipt. Expenses, VAT and the profit on each job sit in the same place.", shot: shot("quote", 818, 797, [410, 372], "A quote the customer accepted, with her signature", true) },
      { day: "Thursday, after delivery" },
      { from: "office", who: "Nukhba Office", time: "4:30", text: "Mariam, how was your experience with us, from 1 to 5?", auto: "Automatic message" },
      { from: "customer", who: "Mariam", time: "4:41", text: "5, and thank you Khalid" },
      { h: "Automation follows up, in your words", p: "The company chose to ask this after delivery. You can build others the same way: a reminder before an appointment, a task when a stage changes, an alert to the manager on a low score. The program never sends a sentence you didn't write." },
      { day: "End of the month" },
      { h: "The manager knows who replies and who is late", p: "How many messages each employee sent, how long they usually take to answer, how many requests they closed. The figures come from the chats themselves; nobody fills in a report.", shot: shot("team", 1160, 640, [390, 516], "Team report: each employee's messages, reply speed and cards") },
    ],
    sees: {
      h: "Who sees what?",
      p: "A salesperson can't see a colleague's customers or find them in search. The rule is applied in the database itself, not by hiding a button. Choose someone to see their inbox.",
      pick: "Open the inbox as", people: ["Khalid", "Reem", "Salem"], roles: ["Sales", "Sales", "Manager"], count: "{n} of 6 chats", owner: "Owner: {name}", none: "",
      rows: [
        { name: "Mariam Al Kaabi", text: "I've just signed it. When does it arrive?", time: "11:20", owner: 0 },
        { name: "Saeed Al Ameri", text: "Send me photos of the white table", time: "10:52", owner: 1 },
        { name: "Hind Al Hosani", text: "Do you deliver to Al Ain?", time: "10:31", owner: 0 },
        { name: "Rashid Al Shamsi", text: "The price works, go ahead", time: "9:47", owner: 1 },
        { name: "Dana Al Zaabi", text: "I need the invoice in the company's name", time: "9:20", owner: 1 },
        { name: "Omar Al Balushi", text: "Are we still on for 11 tomorrow?", time: "8:58", owner: 0 },
      ],
    },
    faq: {
      h: "What company owners ask us",
      items: [
        { q: "Do I need a new number or Meta's approval?", a: "No. You link your current number by scanning a QR code from your phone, the way you link WhatsApp Web. WhatsApp stays on your phone, and you can use both." },
        { q: "Can my number be restricted?", a: "Linking this way is not an official WhatsApp service. Ordinary daily use carries little risk; bulk sending to people who never wrote to you is the main cause of restrictions. That is why the program sends campaigns slowly, with a daily limit per number, and stops for anyone who asks.", link: { href: "/help/avoid-ban", text: "How to protect your number" } },
        { q: "What happens when an employee leaves?", a: "You hand their customers, cards and tasks to a colleague from one page. The chats are kept by the company, not only on their phone." },
        { q: "Can I bring customers from my current system?", a: "Yes. Import customers from Excel or CSV, and we move customers, opportunities and chats from GoHighLevel." },
        { q: "Does it work on a phone?", a: "Yes. It runs in the browser on phones and computers. Add it to your home screen and it works like an app, with notifications." },
        { q: "How does a subscription start?", a: "Write your request at the end of this page. We contact you on WhatsApp, agree on the package, then open your company's account and help you link the first number. There is no online payment on the site for now." },
        { q: "Is my company's data separate from others'?", a: "Yes. Each company's data is isolated, and we back it up every day. Each time our support team enters your account, it is logged." },
      ],
    },
    plans: {
      h: "Packages", p: "They differ in how many numbers and employees you have, and in the tools. Tell us what you need and we'll suggest the right one.",
      price: "Price", month: "a month", year: "a year", onAsk: "Agreed with your request", noPrice: "The price comes with our reply.", users: "Employees", numbers: "WhatsApp numbers", more: "Adding more", extra: "number {n}, employee {u}", noLimit: "No limit", until: "until {d}", yes: "Yes", no: "No", vat: "Prices exclude VAT.", choose: "Request {name}", all: "Compare packages",
      rows: [
        { key: "inbox", label: "Shared inbox" }, { key: "work", label: "Cards and workflows" }, { key: "forms", label: "Forms and tasks" }, { key: "scheduled", label: "Scheduled messages" },
        { key: "automations", label: "Automation" }, { key: "finance", label: "Quotes and invoices" }, { key: "campaigns", label: "Campaigns" }, { key: "reports", label: "Reports" }, { key: "api", label: "Connecting other programs" },
      ],
    },
    form: {
      h: "Write to us, the way Mariam did", p: "One person will follow your request, and you'll know their name from the first reply.",
      company: "Company name", name: "Your name", phone: "WhatsApp number", users: "Employees", numbers: "WhatsApp numbers", plan: "Package", unsure: "Not decided yet", note: "What should the program fix for you?", notePh: "Example: we have three numbers and requests get lost between them",
      send: "Send request", sending: "Sending…", done: "We have your request, {name}", doneP: "We'll message you on WhatsApp at the number you wrote.", phoneBad: "That number isn't right. Include the country code, like +971 50 123 4567", failed: "The request didn't arrive. Try again, or message us on WhatsApp.", many: "We already have several requests from your device. Message us on WhatsApp and we'll continue there.", direct: "Or message us on WhatsApp now", privacy: "We use your details only to answer your request.", privacyLink: "Privacy policy",
    },
    foot: { help: "Read next", rights: "", site: "This site", home: "Home" },
  },
};
/** Help articles worth reading before buying; they also lead search engines into the help center. */
export const READ_NEXT = ["link-number", "who-sees-what", "import-customers", "campaigns", "flows"] as const;
