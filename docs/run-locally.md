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
  -e ADMIN_EMAIL=you@example.com -e ADMIN_NAME="اسمك" -e ADMIN_PASSWORD="كلمة-مرور-طويلة" \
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
