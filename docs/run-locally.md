# تشغيل DT-CRM على جهازك

للتجربة فقط. الجهاز لازم يكون شغّال عشان يشتغل الواتساب، فهذا مو بديل للسيرفر.

## المتطلبات

- **Docker Desktop** (ويندوز أو ماك) أو Docker على لينكس.
- **Git**.

## الخطوات

```bash
git clone https://github.com/Digititiech/DT-CRM.git
cd DT-CRM
cp .env.local.example .env
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

أول مرة ياخذ كم دقيقة. بعدها أنشئ حساب المسؤول (غيّر البيانات):

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml run --rm \
  -e ADMIN_EMAIL=you@example.com -e ADMIN_NAME="اسمك" -e ADMIN_PASSWORD='كلمة-مرور-طويلة' \
  -e COMPANY_SLUG=etmam -e COMPANY_NAME="اسم الشركة" \
  migrate npx tsx src/db/seed-admin.ts
```

هذا ينشئ الشركة (إذا ما كانت موجودة) ومديرها. ولحساب **مدير المنصة** (يدير كل الشركات ويدخل أي شركة):

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml run --rm \
  -e ADMIN_EMAIL=platform@example.com -e ADMIN_NAME="مدير المنصة" -e ADMIN_PASSWORD='كلمة-مرور-طويلة' -e PLATFORM=1 \
  migrate npx tsx src/db/seed-admin.ts
```

افتح **http://localhost:3000** وسجّل دخول.

## ربط رقم واتساب

الإعدادات ← أرقام الواتساب ← أضف الرقم ← «ربط بالـ QR»، وامسح الرمز من الجوال
(واتساب ← الأجهزة المرتبطة ← ربط جهاز). استخدم رقم تجربة، مو رقم العميل.

## أوامر مفيدة

```bash
# إيقاف
docker compose -f docker-compose.yml -f docker-compose.local.yml down
# السجلات
docker compose -f docker-compose.yml -f docker-compose.local.yml logs -f app gowa worker
# تحديث لآخر نسخة
git pull && docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

البيانات تبقى بين التشغيلات (في Docker volumes). لمسحها كلها: `down -v`.

## استيراد بيانات GoHighLevel (على جهازك)

البرنامج يقرأ من GoHighLevel فقط (لا يغيّر ولا يحذف شيئاً هناك)، ويستورد:
الموظفين ← العملاء (مع الوسوم والحقول والمسؤول والمتابعين) ← الفرص كتذاكر
(النشطة آخر 90 يوماً تبقى مفتوحة، والأقدم تُؤرشف) ← المحادثات (حوالي 1.2 مليون رسالة).

**1. أنشئ مفتاح قراءة فقط** في GoHighLevel:
Settings ← Private Integrations ← Create، واختر الصلاحيات التالية فقط:
`contacts.readonly`, `opportunities.readonly`, `conversations.readonly`,
`conversations/message.readonly`, `locations/customFields.readonly`, `users.readonly`

**2. ضعه في ملف `.env`** (لا ترسله في المحادثة ولا ترفعه إلى GitHub):

```
GHL_PRIVATE_TOKEN=المفتاح-هنا
GHL_LOCATION_ID=معرّف-الحساب-الفرعي
```

**3. شغّل الاستيراد** (والبرنامج شغّال بالأمر `up` من الخطوات أعلاه):

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml run --rm migrate \
  npx tsx src/import/ghl.ts --company etmam --steps users,contacts,opportunities,messages
```

- `--company` هو الاسم المختصر للشركة اللي بتستورد لها (يشتغل داخل هالشركة فقط).
  إذا كان عندك حساب من قبل تعدد الشركات، شركتك اسمها المختصر `default`.
- يمكنك تشغيل خطوة واحدة، مثل `--steps messages`.
- آمن أن تعيد تشغيله: لا يكرّر شيئاً، ويكمل الرسائل من آخر نقطة وصل لها.
  أعد تشغيله يوم الانتقال لجلب الجديد فقط.
- لا يستبدل ما عدّلتموه داخل DT-CRM (الاسم، المسؤول، الحقول)؛ يملأ الفراغات فقط.
- الموظفون يُنشأون **غير مفعّلين وبلا كلمة مرور**: فعّلهم من الإعدادات ← الموظفون.
- المحادثات القديمة تظهر تحت رقم باسم «سجل GoHighLevel»، والمرفقات تفتح من روابط GoHighLevel.
  نزّلها لاحقاً إن أردت الاحتفاظ بها بعد إغلاق الحساب.
- في النهاية يطبع تقريراً بالأعداد. قارنه بأعداد GoHighLevel (حوالي 29.5 ألف عميل و58 ألف فرصة).

**النقل إلى السيرفر لاحقاً:** إما تعيد تشغيل نفس الأمر على السيرفر، أو تنقل قاعدة البيانات:
`docker compose exec postgres pg_dump -U dtcrm_owner dtcrm > dtcrm.sql` ثم تستعيدها هناك.
احذف `GHL_PRIVATE_TOKEN` من `.env` واحذف المفتاح من GoHighLevel بعد الانتهاء.
