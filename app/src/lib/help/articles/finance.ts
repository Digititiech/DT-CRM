import type { Article } from "../types";

export const FINANCE: Article[] = [
  {
    slug: "quotes", category: "finance", pages: ["/finance/quotes"], related: ["invoices", "finance-setup", "document-design"],
    ar: {
      title: "عروض الأسعار", summary: "أنشئ عرضاً، وأرسله، ودع العميل يقبله من هاتفه، ثم حوّله إلى فاتورة.", keywords: "عرض سعر خصم تخفيض موافقة المدير على الخصم ارسال بريد تسعيرة كوتيشن quotation quote قبول توقيع رابط",
      body: `
## إنشاء عرض
1. من [[nav.finance]] اضغط [[finance.newQuote]]. أو من ملف العميل أو البطاقة ليُربط بهما.
2. اختر العميل، وأضف البنود. لكل بند كمية وسعر وخصم وضريبة.
3. حدد [[finance.ed_validUntil]].
4. احفظه مسودة، أو اضغط [[finance.ed_saveIssue]].

يأخذ العرض رقمه عند الإصدار، ولا يتغير محتواه بعد ذلك.

![عرض سعر في صفحته](quote)

## الخصم
اكتب خصماً لكل بند، أو خصماً على الإجمالي من خانة [[finance.dc_doc]]. اختر نسبة أو مبلغاً ثابتاً. يُطرح خصم البنود أولاً، ثم خصم الإجمالي، وتُحسب الضريبة على الصافي.

إذا زاد مجموع الخصم على سقفك، فاكتب السبب واضغط [[finance.dc_saveAsk]]. لا يصدر العرض قبل موافقة المدير. السقف يحدده المدير، وشرحه في [إعداد المالية](help:finance-setup).

## إرساله
1. من صفحة العرض اضغط [[finance.sp_send]].
2. اختر واتساب أو البريد، وراجع النص الذي يسبق الرابط.
3. اضغط [[finance.sp_review]] ثم [[finance.sp_agree]].

يصل العميل رابط يفتح العرض دون تسجيل دخول. وكل إرسال يُسجَّل في [[finance.sp_log]] باسم من أرسل ووقته. أو استخدم [[finance.act_copy]] لترسل الرابط بنفسك.

عندما يفتحه العميل تظهر لك علامة بالوقت.

## رد العميل
يضغط العميل [[finance.pub_accept]] أو [[finance.pub_reject]] من الرابط. وقد تطلب منه توقيعاً، حسب إعداد [[finance.set_quoteAccept]].

إذا وافق بالهاتف أو على ورق، فاضغط [[finance.act_accept]]. يُكتب على المستند أن الموظف سجّل القبول.

## تحويله إلى فاتورة
اضغط [[finance.act_toInvoice]]. تُفتح فاتورة مسودة بالبنود نفسها، راجعها ثم أصدرها.
`,
    },
    en: {
      title: "Quotes", summary: "Create a quote, send it, let the customer accept on their phone, then turn it into an invoice.", keywords: "discount approval quotation quote price offer accept sign link estimate",
      body: `
## Creating a quote
1. In [[nav.finance]] choose [[finance.newQuote]]. Or start from a customer or card to link it.
2. Choose the customer and add lines. Each has a quantity, price, discount and tax.
3. Set [[finance.ed_validUntil]].
4. Save it as a draft, or choose [[finance.ed_saveIssue]].

A quote gets its number when issued, and its content doesn't change after that.

![A quote on its page](quote)

## Discounts
Give a discount on a line, or on the whole total under [[finance.dc_doc]]. Choose a percentage or a fixed amount. Line discounts come off first, then the one on the total, and VAT is worked out on what is left.

If the discounts together pass your limit, write the reason and choose [[finance.dc_saveAsk]]. The quote can't be issued before an admin agrees. Admins set the limit; see [Setting up finance](help:finance-setup).

## Sending it
1. On the quote's page choose [[finance.sp_send]].
2. Choose WhatsApp or email, and check the text before the link.
3. Choose [[finance.sp_review]], then [[finance.sp_agree]].

The customer gets a link that opens the quote without signing in. Every send is kept in [[finance.sp_log]] with who sent it and when. Or use [[finance.act_copy]] to send the link yourself.

When the customer opens it, you see the time.

## The customer's answer
The customer chooses [[finance.pub_accept]] or [[finance.pub_reject]] on the link. They may be asked to sign, depending on the [[finance.set_quoteAccept]] setting.

If they agreed by phone or on paper, choose [[finance.act_accept]]. The document then says an employee recorded it.

## Turning it into an invoice
Choose [[finance.act_toInvoice]]. A draft invoice opens with the same lines; check it and issue it.
`,
    },
  },
  {
    slug: "invoices", category: "finance", features: ["finance"], pages: ["/finance", "/finance/invoices", "/finance/new", "/finance/docs", "/finance/statement"], related: ["payments", "deliveries", "quotes", "finance-setup"],
    ar: {
      title: "الفواتير وإلغاؤها", summary: "من المسودة إلى الإصدار والإرسال، وكيف تصحح فاتورة خاطئة.", keywords: "كشف حساب العميل تذكير بالسداد تحصيل متاخرات ارسال الفاتورة بالبريد فاتورة ضريبية اصدار تعديل فاتورة الغاء حذف اشعار دائن خطأ في الفاتورة مرتجع invoice",
      body: `
## إنشاء فاتورة
1. من [[nav.finance]] اضغط [[finance.newInvoice]]، أو حوّل عرض سعر مقبولاً.
2. اختر العميل والبنود. زر [[finance.ed_fromCatalog]] يضيف خدمة محفوظة بسعرها.
3. راجع [[finance.ed_dueDate]] ثم [[finance.ed_saveIssue]].

المسودة تُعدَّل وتُحذف بحرية. بعد الإصدار تأخذ رقماً متسلسلاً وتدخل الحسابات.

## إرسالها
اضغط [[finance.sp_send]]، واختر واتساب أو البريد، وراجع الرسالة ثم وافق على إرسالها. وللطباعة أو PDF اضغط [[finance.act_print]].

## التذكير بالسداد
في الفاتورة التي بقي منها مبلغ يظهر [[finance.sp_remind]]. يبدأ بالنص الذي كتبته شركتك، ويراجعه الموظف ولا يخرج قبل ضغط [[finance.sp_agreeRemind]]. ترى متى أُرسل آخر تذكير، ولا يُرسل شيء لمن طلب عدم التواصل.

## كشف حساب العميل
من ملف العميل، تبويب المالية، افتح كشف الحساب: كل فاتورة ودفعة وإشعار دائن بالترتيب والرصيد بعد كل حركة، لأي فترة. يُطبع أو يُنزَّل.

## حالات الفاتورة
- [[finance.st_issued]]: صدرت ولم يُدفع منها شيء.
- [[finance.st_partially_paid]]
- [[finance.st_paid]]
- [[finance.st_overdue]]: مر تاريخ الاستحقاق وبقي مبلغ.

## فاتورة فيها خطأ
الفاتورة الصادرة لا تُعدَّل ولا تُحذف، لأن أرقام الفواتير يجب أن تبقى متسلسلة. الطريقة الصحيحة:
1. افتحها واضغط [[finance.act_credit]] واكتب السبب.
2. أصدر فاتورة جديدة صحيحة.

الإلغاء يحتاج صلاحية منفصلة. وإذا سُجلت عليها دفعة، فألغِ الدفعة أولاً.

## ربحية الفاتورة
اربط المصروفات بالفاتورة ليظهر صافي ربحها في صفحتها. الربط لا يغيّر الحسابات.
`,
    },
    en: {
      title: "Invoices and cancelling them", summary: "From draft to issue and sending, and how to correct a wrong invoice.", keywords: "customer statement payment reminder collection email invoice tax invoice issue edit cancel delete credit note mistake wrong refund",
      body: `
## Creating an invoice
1. In [[nav.finance]] choose [[finance.newInvoice]], or turn an accepted quote into one.
2. Choose the customer and lines. [[finance.ed_fromCatalog]] adds a saved service with its price.
3. Check [[finance.ed_dueDate]], then [[finance.ed_saveIssue]].

A draft can be edited and deleted freely. Once issued it gets a number in sequence and enters the books.

## Sending it
Choose [[finance.sp_send]], pick WhatsApp or email, check the message and agree to send it. To print or save a PDF choose [[finance.act_print]].

## Payment reminders
An invoice with something left to pay shows [[finance.sp_remind]]. It starts with your company's own text; the employee checks it, and nothing leaves before [[finance.sp_agreeRemind]] is pressed. You see when the last reminder went, and nothing is sent to customers who asked not to be contacted.

## The customer's statement
In the customer's file, on the finance tab, open the statement: every invoice, payment and credit note in order with the balance after each, for any period. Print it or download it.

## Invoice statuses
- [[finance.st_issued]]: issued, nothing paid yet.
- [[finance.st_partially_paid]]
- [[finance.st_paid]]
- [[finance.st_overdue]]: the due date has passed and something is left.

## An invoice with a mistake
An issued invoice can't be edited or deleted, because invoice numbers must stay in sequence. The right way:
1. Open it, choose [[finance.act_credit]] and write the reason.
2. Issue a new, correct invoice.

Cancelling needs its own permission. If a payment is recorded on it, void the payment first.

## Profit on an invoice
Tie expenses to the invoice and its page shows the net profit. This doesn't change the books.
`,
    },
  },
  {
    slug: "payments", category: "finance", pages: ["/finance/payments"], related: ["invoices", "expenses", "finance-reports"],
    ar: {
      title: "الدفعات والإيصالات", summary: "سجّل ما دفعه العميل، وأرسل له إيصالاً.", keywords: "دفعة تحصيل سداد ايصال قبض نقد تحويل شيك استلام مبلغ receipt payment",
      body: `
## تسجيل دفعة
1. افتح الفاتورة واضغط [[finance.act_payment]].
2. اكتب المبلغ والتاريخ، واختر [[finance.pay_method]] و[[finance.pay_account]].
3. اضغط [[finance.pay_save]].

يمكن تسجيل عدة دفعات على الفاتورة، ويُحسب المتبقي وحده.

## الإيصال
لكل دفعة إيصال برقم. افتح الدفعة لتطبعه أو ترسل رابطه على واتساب.

## دفعة مسجلة بالخطأ
اضغط [[finance.act_voidPayment]] واكتب السبب. تبقى ظاهرة كملغاة ويعود المبلغ مستحقاً. يحتاج ذلك صلاحية منفصلة.

> البرنامج يسجّل الدفعات ولا يسحبها من بطاقة العميل. الدفع الإلكتروني غير متاح حالياً.
`,
    },
    en: {
      title: "Payments and receipts", summary: "Record what the customer paid and send a receipt.", keywords: "payment receipt collect cash bank transfer cheque received money",
      body: `
## Recording a payment
1. Open the invoice and choose [[finance.act_payment]].
2. Enter the amount and date, and choose [[finance.pay_method]] and [[finance.pay_account]].
3. Choose [[finance.pay_save]].

You can record several payments on one invoice; the balance is worked out by itself.

## The receipt
Every payment has a numbered receipt. Open the payment to print it or send its link on WhatsApp.

## A payment recorded by mistake
Choose [[finance.act_voidPayment]] and write the reason. It stays visible as void and the amount is due again. This needs its own permission.

> The program records payments; it does not charge the customer's card. Online payment isn't available at present.
`,
    },
  },
  {
    slug: "deliveries", category: "finance", pages: ["/finance/deliveries"], related: ["invoices", "finance-setup"],
    ar: {
      title: "سندات التسليم", summary: "سلّم على دفعة أو دفعات، واحصل على تأكيد العميل.", keywords: "تسليم توصيل سند استلام بضاعة delivery note توقيع المستلم",
      body: `
## إصدار سند
1. افتح فاتورة صادرة واضغط [[finance.act_newDelivery]].
2. اكتب في [[finance.dn_now]] كمية كل بند. ما سُلّم سابقاً والمتبقي يظهران لك.
3. اضغط [[finance.dn_issue]] ثم أرسله للعميل.

السند لا يغيّر الحسابات. يوثق التسليم فقط.

## تأكيد العميل
يفتح الرابط ويضغط [[finance.pub_confirmReceipt]]، بتوقيع أو بدونه حسب إعداداتك. وإذا وقّع على ورق، فسجّله من [[finance.act_received]].

## سند خاطئ
[[finance.act_voidDelivery]] يعيد الكميات إلى المتبقي لتصدر سنداً صحيحاً.
`,
    },
    en: {
      title: "Delivery notes", summary: "Deliver at once or in parts, and get the customer's confirmation.", keywords: "delivery note goods received signature partial shipment",
      body: `
## Issuing a note
1. Open an issued invoice and choose [[finance.act_newDelivery]].
2. Under [[finance.dn_now]] enter each line's quantity. You see what was delivered before and what is left.
3. Choose [[finance.dn_issue]], then send it to the customer.

A note doesn't change the books. It only documents the delivery.

## The customer's confirmation
They open the link and choose [[finance.pub_confirmReceipt]], with or without a signature depending on your settings. If they signed on paper, record it with [[finance.act_received]].

## A wrong note
[[finance.act_voidDelivery]] puts the quantities back so you can issue a correct one.
`,
    },
  },
  {
    slug: "expenses", category: "finance", pages: ["/finance/expenses"], related: ["payments", "finance-reports", "invoices"],
    ar: {
      title: "المصروفات", summary: "سجّل ما تدفعه الشركة مع صورة الإيصال، واربطه بفاتورة العميل.", keywords: "مصروف مصاريف تكاليف ايجار راتب ايصال ضريبة المدخلات مورد expense cost",
      body: `
## تسجيل مصروف
1. من [[nav.finance]] › [[finance.tab_expenses]] اضغط [[finance.ex_add]].
2. اختر [[finance.ex_category]] و[[finance.ex_from]]: الصندوق أو البنك.
3. اكتب المبلغ قبل الضريبة، ثم ضريبة المدخلات إن وُجدت.
4. أرفق [[finance.ex_file]] واحفظ.

## ربطه بفاتورة
في [[finance.ex_job]] اختر فاتورة العميل الذي صُرف المبلغ لأجله. يظهر الربح في صفحة الفاتورة وفي التقارير. ويمكن الربط لاحقاً.

## نوع غير موجود
أضف أنواع المصروفات والحسابات البنكية من [[nav.settings]] › [[settings.menu.finance]]، قسم [[finance.set_accounts]].

## تصحيح خطأ
[[finance.ex_void]] مع كتابة السبب، ثم سجّل المصروف الصحيح.
`,
    },
    en: {
      title: "Expenses", summary: "Record what the company pays with a photo of the receipt, and tie it to a customer's invoice.", keywords: "expense cost rent salary receipt input vat supplier",
      body: `
## Recording an expense
1. In [[nav.finance]] › [[finance.tab_expenses]] choose [[finance.ex_add]].
2. Choose [[finance.ex_category]] and [[finance.ex_from]]: cash or bank.
3. Enter the amount before tax, then input tax if any.
4. Attach [[finance.ex_file]] and save.

## Tying it to an invoice
Under [[finance.ex_job]] choose the invoice the money was spent for. Profit shows on the invoice and in reports. You can also do this later.

## A category is missing
Add expense types and bank accounts in [[nav.settings]] › [[settings.menu.finance]], under [[finance.set_accounts]].

## Correcting a mistake
[[finance.ex_void]] with a reason, then record the right one.
`,
    },
  },
  {
    slug: "finance-reports", category: "finance", pages: ["/finance/reports"], related: ["invoices", "expenses", "reports"],
    ar: {
      title: "التقارير المالية", summary: "الأرباح والضريبة ومن عليه مبالغ متأخرة.", keywords: "ارباح خسائر ضريبة القيمة المضافة ذمم ديون متاخرات كشف تقرير مالي محاسب vat",
      body: `
من [[nav.finance]] › [[finance.tab_reports]]. اختر الفترة ثم اقرأ:
- الأرباح والخسائر: الإيرادات ناقص المصروفات.
- ملخص الضريبة: ضريبة المبيعات والمدخلات والصافي.
- [[finance.r_aging]]: من عليه مبالغ، ومنذ كم يوماً.
- [[finance.r_cash]]: الرصيد مجموع كل الحركات منذ البداية، لا حركات الفترة وحدها. اضغط [[finance.r_entries]] لترى الحركات التي كوّنته.
- [[finance.r_sales]].
- [[finance.jp_report]].

إذا تغيّرت عملة الشركة، فاختر العملة من أعلى التقرير.

اضغط [[finance.r_export]] لترسلها إلى المحاسب.

> ملخص الضريبة للمراجعة، ولا يقدَّم الإقرار من البرنامج. راجعه مع محاسبك قبل التقديم.
`,
    },
    en: {
      title: "Financial reports", summary: "Profit, VAT, and who owes you and since when.", keywords: "profit loss vat summary receivables debts overdue accountant report",
      body: `
In [[nav.finance]] › [[finance.tab_reports]]. Choose the period, then read:
- Profit and loss: income less expenses.
- VAT summary: tax on sales, input tax and the net.
- [[finance.r_aging]]: who owes money, and for how many days.
- [[finance.r_cash]]: the balance is every entry since the start, not only the period. Open [[finance.r_entries]] to see the entries behind it.
- [[finance.r_sales]].
- [[finance.jp_report]].

If the company changed its currency, choose the currency at the top of the report.

Choose [[finance.r_export]] to send them to your accountant.

> The VAT summary is for review; the return isn't filed from the program. Go through it with your accountant first.
`,
    },
  },
  {
    slug: "finance-setup", category: "finance", pages: ["/settings/finance", "/finance/items"], related: ["document-design", "invoices", "company-settings"],
    ar: {
      title: "إعداد المالية والضريبة والأسعار", summary: "اضبطها مرة قبل أول فاتورة: الضريبة والترقيم والبنك وقائمة خدماتك.", keywords: "سقف الخصم صلاحية الخصم عملة غير مسجل في الضريبة ضريبة رقم ضريبي trn ترقيم الفواتير iban بنك خدمات منتجات اسعار كتالوج شروط",
      body: `
من [[nav.settings]] › [[settings.menu.finance]]. كل قسم يُحفظ وحده.

## قبل أول فاتورة
من [[nav.finance]] اضغط [[finance.setup.open]]، واملأ صفحة واحدة:
1. الدولة: منها تأتي العملة ونسبة الضريبة وشكل الرقم الضريبي.
2. الاسم القانوني للشركة.
3. هل الشركة مسجلة في الضريبة؟ إن كانت مسجلة فاكتب رقمها الضريبي، وتصدر الفواتير باسم [[finance.taxInvoice]]. وإن لم تكن فاختر [[finance.setup.not_registered]].
4. بادئات الترقيم.

لا يصدر أي عرض أو فاتورة قبل إكمالها. تستطيع حفظ المسودات، ويظهر فيها ما ينقص.

بعدها أضف بيانات التحويل البنكي والشروط من [[finance.set_texts]].

## سقف الخصم
في [[finance.dc_capTitle]] حدد أعلى خصم يصدره الموظف دون موافقة. قبل أن تحدده يكون 0%، أي أن كل خصم من موظف يحتاج موافقتك. ولموظف بعينه ضع سقفاً خاصاً في صفحته من [[settings.menu.users]]. ما زاد يصلك طلباً بالسبب في صفحة المستند، فتوافق أو ترفض، ويبقى القرار مسجلاً. المدراء بلا سقف.

## تغيير العملة
غيّر الدولة من [[settings.general.region_title]]. المستندات الصادرة تبقى بعملتها، وتُسدَّد بها، وتظهر كل عملة وحدها في التقارير. المسودات تحتاج فتحاً وحفظاً من جديد، وأسعار قائمة الخدمات لا تُحوَّل: راجعها.

## رسالة واتساب مع المستند
النص تكتبه أنت في [[finance.set_waText]]. إن تركته فارغاً، يُرسل الرابط وحده.

## كيف يوافق العميل
في [[finance.set_acceptance]] اختر: بالتوقيع، أو عبر الرابط، أو كما يختار العميل.

## قائمة الخدمات
من [[nav.finance]] › [[finance.tab_items]] أضف خدماتك بأسعارها، ثم اخترها من القائمة في أي عرض أو فاتورة. تغيير السعر لا يمس المستندات السابقة.
`,
    },
    en: {
      title: "Setting up finance, tax and prices", summary: "Do this once before the first invoice: tax, numbering, bank and your services.", keywords: "discount limit cap currency not registered vat tax number trn invoice numbering iban bank services products prices catalogue terms",
      body: `
In [[nav.settings]] › [[settings.menu.finance]]. Each section saves on its own.

## Before your first invoice
In [[nav.finance]] choose [[finance.setup.open]] and fill in one page:
1. Country: it sets the currency, VAT rate and the form of the tax number.
2. The company's legal name.
3. Is the company registered for VAT? If so, enter its tax number, and invoices are headed [[finance.taxInvoice]]. If not, choose [[finance.setup.not_registered]].
4. Numbering prefixes.

No quote or invoice is issued before this is complete. You can save drafts, and they show what is missing.

Then add bank details and terms under [[finance.set_texts]].

## The discount limit
Under [[finance.dc_capTitle]] set the highest discount an employee can issue alone. Until you do it is 0%, so every discount by an employee needs your approval. For one employee, set their own limit on their page in [[settings.menu.users]]. Anything above it reaches you as a request with its reason on the document's page; you agree or refuse, and the decision stays on record. Admins have no limit.

## Changing the currency
Change the country under [[settings.general.region_title]]. Issued documents keep their currency and are paid in it, and reports show each currency on its own. Drafts need opening and saving again, and prices in your list of services are not converted: check them.

## The WhatsApp message with a document
You write it in [[finance.set_waText]]. If it is empty, only the link is sent.

## How customers agree
Under [[finance.set_acceptance]] choose: by signature, through the link, or as the customer prefers.

## Your list of services
In [[nav.finance]] › [[finance.tab_items]] add services with prices, then pick them in any quote or invoice. Changing a price doesn't touch earlier documents.
`,
    },
  },
  {
    slug: "document-design", category: "finance", related: ["finance-setup"],
    ar: {
      title: "تصميم الفواتير والختم", summary: "شكل المستند ولونه وخطه وشعاره وختمه وتذييله.", keywords: "شكل الفاتورة تصميم شعار ختم توقيع لون خط قالب الفاتورة لوجو",
      body: `
من [[nav.settings]] › [[settings.menu.design]].

1. اختر [[finance.ds_layout]]: كلاسيكي أو عصري أو بسيط أو رسمي.
2. اختر [[finance.ds_accent]] و[[finance.ds_font]].
3. حدد [[finance.ds_show]]: الشعار، والختم، وخانات التوقيع، والبيانات البنكية.
4. ارفع الختم من [[finance.ds_stampUpload]]. صورة PNG بخلفية شفافة أفضل.
5. اكتب التذييل، وراجع المعاينة، ثم [[finance.ds_save]].

التصميم يُطبَّق على كل المستندات، القديمة أيضاً. يتغير الشكل فقط، ولا يتغير المحتوى.

## الشعار لا يظهر
ارفعه من [[settings.menu.general]]، وتأكد أن [[finance.ds_showLogo]] مفعّل.
`,
    },
    en: {
      title: "Invoice design and stamp", summary: "The layout, colour, font, logo, stamp and footer of your documents.", keywords: "invoice look design logo stamp signature colour font template",
      body: `
In [[nav.settings]] › [[settings.menu.design]].

1. Choose a [[finance.ds_layout]]: classic, modern, minimal or formal.
2. Choose [[finance.ds_accent]] and [[finance.ds_font]].
3. Set [[finance.ds_show]]: logo, stamp, signature boxes and bank details.
4. Upload the stamp with [[finance.ds_stampUpload]]. A PNG with a transparent background looks best.
5. Write the footer, check the preview, then [[finance.ds_save]].

The design applies to all documents, earlier ones too. Only the look changes, not the content.

## The logo doesn't show
Upload it in [[settings.menu.general]] and check that [[finance.ds_showLogo]] is on.
`,
    },
  },
];
