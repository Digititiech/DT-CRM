# ملف مراجعة Meta: مسودة (2027-01-01)

مسودة للمراجعة من مِعمار. **لا يُقدَّم شيء ولا يُنشر التطبيق إلا بأمر يوسف.** لا يوجد في هذا الملف أي سر أو كلمة مرور.

## 1. قبل التقديم
| المطلوب | من يقوم به | الحالة |
|---|---|---|
| توثيق نشاط الشركة (Business verification) | يوسف | يؤكده يوسف |
| تسجيل التطبيق كمزوّد تقني (Tech Provider) لواتساب Meta الرسمي | يوسف | يؤكده يوسف |
| نشر سياسة الخصوصية والشروط وصفحة حذف البيانات | يوسف من إعدادات المنصة | الصفحات موجودة |
| قبول Verify and save للقنوات الثلاث | يوسف بعد النشر | بانتظار النشر |
| شاشات الرسائل والتعليقات وواتساب Meta الرسمي تعمل على شركة تجريبية | المبرمج | لم تُبنَ بعد |
| تصوير الفيديو من الشاشات الحقيقية | المبرمج مع يوسف | بعد البند السابق |

Meta تراجع استعمالاً حقيقياً. لا يُقدَّم الطلب قبل أن تعمل الشاشات فعلاً.

## 2. التصنيف المقترح
- نوع التطبيق: Business.
- الفئة (Category): Business and Pages. تُراجع القائمة وقت التقديم.
- دوره: مزوّد تقني يخدم شركات أخرى، فيحتاج Advanced Access لكل صلاحية.

## 3. الصلاحيات وسببها
النص الإنجليزي هو المقترح لخانة الاستعمال عند Meta.

### الدفعة الأولى: الرسائل
| الصلاحية | لماذا نحتاجها | Text for Meta |
|---|---|---|
| `pages_show_list` | ليختار مدير الشركة صفحته | The company admin signs in and picks which of their Pages to connect to their DT-CRM inbox. |
| `pages_manage_metadata` | لاستقبال أحداث الصفحة | Subscribes the chosen Page to webhooks, so new customer messages reach the inbox. |
| `pages_read_engagement` | اسم الصفحة وصورتها، ويعتمد عليها `instagram_basic` | Shows the connected Page's name and picture in settings and in the inbox. |
| `business_management` | إظهار الصفحات المملوكة لمحفظة أعمال عند الربط | Most Pages belong to a business portfolio, and Meta lists those Pages to the app only with this permission. Used only to read which Pages the person chose; nothing in the portfolio is changed. |
| `pages_messaging` | قراءة رسائل ماسنجر والرد عليها | Employees read and answer messages customers send to the Page, inside the allowed reply window. |
| `instagram_basic` | اسم حساب إنستغرام وصورته | Shows which professional account is connected. |
| `instagram_manage_messages` | قراءة رسائل إنستغرام والرد عليها | Employees read and answer Instagram Direct messages from the same inbox. |
| ميزة Human Agent | رد الموظف بين 24 ساعة و7 أيام | An employee answers a question that took longer than 24 hours to resolve. Never used for automated messages; the program blocks it. |

### الدفعة الثانية: التعليقات
| الصلاحية | لماذا نحتاجها | Text for Meta |
|---|---|---|
| `pages_read_user_content` | قراءة تعليقات منشورات الصفحة | Shows customers' comments on the company's own posts. |
| `pages_manage_engagement` | الرد على التعليق وإخفاؤه وحذفه | Employees reply to, hide or delete comments on the company's own posts. |
| `instagram_manage_comments` | مثلها لإنستغرام | Employees reply to, hide or delete comments on the company's own media. |

### الدفعة الثالثة: واتساب Meta الرسمي
| الصلاحية | لماذا نحتاجها | Text for Meta |
|---|---|---|
| `whatsapp_business_management` | ربط الرقم وإدارة القوالب | The company connects its own WhatsApp Business account through Embedded Signup and manages its templates. |
| `whatsapp_business_messaging` | إرسال الرسائل واستقبالها | Employees answer customers, and send approved templates to customers who agreed to receive them. |

لا نطلب صلاحيات الإعلانات أو النشر في هذه المرحلة.

**`business_management` قيد التحقق (2027-01-02):** كانت مستبعدة، وأُضيفت لأن Meta لا تُدرج صفحات المحافظ دونها. صلاحية واسعة: تسمح بالقراءة والكتابة في مدير الأعمال، ونحن نستخدمها لقراءة القائمة فقط.
- قبل الاعتماد تعمل لأصحاب الأدوار في التطبيق وحدهم. لأي عميل آخر تحتاج وصولاً متقدماً: مراجعة التطبيق والتحقق من النشاط.
- بعض المطورين رُفض طلبهم لها. إن رُفضت فالبديل الذي نختبره أولاً: قراءة الصفحة برقمها حين تذكره Meta في الدخول.
- لا تدخل طلب المراجعة قبل أن يثبت الاختبار الحقيقي أنها لازمة.

## 4. حساب المراجعة
- شركة «تجريبي 1» أو Digiti Tech ببيانات مختلقة فقط، وصفحة فيسبوك وحساب إنستغرام تجريبيان.
- مستخدم خاص بالمراجع، دوره مدير الشركة حتى يرى صفحة الربط، والشركة مضافة إلى «شركات التجربة».
- ينشئ يوسف كلمة المرور ويكتبها في نموذج Meta مباشرة. لا تمر في محادثة.
- يُوقف الحساب بعد انتهاء المراجعة.

## 5. فيديو الاستعمال
بواجهة إنجليزية، دون بيانات حقيقية، مع ظهور عنوان المتصفح. مقطع لكل دفعة.

**الرسائل**
1. الدخول إلى DT-CRM، ثم Settings › Integrations › Meta.
2. الضغط على Connect Meta account وإظهار صفحة Meta وكل صلاحية.
3. اختيار الصفحة وحساب إنستغرام وتفعيل الرسائل.
4. إرسال رسالة من حساب عميل تجريبي إلى ماسنجر، وظهورها في الصندوق، والرد عليها، ووصول الرد. ثم الخطوات نفسها لإنستغرام.
5. إظهار عدّاد نافذة الرد وإغلاق الإرسال بعد انتهائها.
6. فك الربط وإظهار توقف الاستقبال.

**التعليقات**
تعليق من حساب تجريبي، ثم ظهوره، ثم رد عام وإخفاء وحذف ورد خاص واحد.

**واتساب Meta الرسمي**
Embedded Signup، ثم رسالة واردة ورد، ثم إنشاء قالب وإرساله. يظهر اسم القناة «Official WhatsApp from Meta» منفصلاً عن «WhatsApp QR».

## 6. المصادر
- https://developers.facebook.com/docs/permissions/
- https://developers.facebook.com/docs/facebook-login/facebook-login-for-business
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/implementation
- https://developers.facebook.com/docs/graph-api/reference/app/subscriptions/
