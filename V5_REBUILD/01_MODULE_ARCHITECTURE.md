# Syria Cash V5 — بنية الوحدات المقترحة

## المبدأ
ملف تشغيل صغير يربط الوحدات فقط. كل مجال أعمال يملك منطقاً وواجهات وخدمات ومستودع بيانات واختبارات خاصة به. لا يُنشأ ملف مستقل لكل زر أو callback؛ بل لكل مسؤولية متماسكة.

## شجرة مقترحة

```text
src/
  index.js                       # Cloudflare Worker entry
  app/
    router.js                     # HTTP route dispatch
    telegram-router.js            # update dispatch
    callback-router.js            # callback dispatch
    message-router.js             # message/state dispatch
  core/
    config.js
    errors.js
    validation.js
    time.js
    money.js
    crypto.js
    logger.js
    permissions.js
    idempotency.js
    leases.js
  infrastructure/
    db/client.js
    db/schema.js
    db/migrations/
    telegram/client.js
    telegram/keyboards.js
    telegram/formatting.js
    cache/settings-cache.js
  features/
    market/{rates,gold,calculators,alerts}/
    sham-exchange/
    points/{wallet,ledger,topups,redemptions,promo-codes}/
    referrals/
    raffles/{campaigns,tickets,draws,prizes,claims,digital-inventory}/
    ads/
    broadcasts/
    automatic-channel/
    support/
    bots/
    account/{profile,operations,favorites,receipts,sharing}/
    games/{wheel,scratch,golden-tree}/
    forced-subscription/
  admin/{telegram,web,policies}/
  web/{receipts,games,shared}/
  scheduled/{index.js,tasks/}
tests/{unit,integration,contract,security,regression}/
```

## قواعد الاعتماد
1. core لا يستورد أي ميزة.
2. infrastructure يوفر D1 وTelegram والتخزين المؤقت؛ لا يحتوي قواعد أعمال.
3. كل feature يملك services وrepository وhandlers وvalidators وtests حسب الحاجة.
4. الواجهة تستدعي خدمة المجال، ولا تنفذ SQL أو حسابات مالية مباشرة.
5. لا تصل ميزة إلى تفاصيل ميزة أخرى؛ استخدم خدمة/عقداً عاماً واضحاً.
6. كل عمليات النقاط تمر عبر points ledger، وكل عملية مالية عبر خدمة مجال مالية معتمدة.
7. إرسال Telegram منفصل عن commit مالي، مع حالة إشعار مستقلة وidempotency/recovery.
8. كل callback يعيد التحقق من المستخدم والملكية والحالة والصلاحية على الخادم.
9. لا تعتمد أي عملية مالية على قيمة يرسلها العميل دون إعادة حسابها من بيانات موثوقة.
10. المهام المجدولة تستدعي خدمات المجالات ولا تعيد تنفيذ منطق الأعمال.
11. migrations إضافية فقط، وتختبر من قاعدة فارغة ومن نسخة مماثلة للإنتاج.
12. لا تعتمد على ذاكرة isolate لقفل مالي أو حالة دائمة.

## العقود المقترحة لكل ميزة
- handlers: استقبال Telegram/HTTP فقط.
- service: قواعد العمل والتحقق من الانتقالات.
- repository: SQL وقراءة/كتابة D1.
- schemas: شكل البيانات والتحقق منها.
- views: نصوص Telegram وواجهات HTML.
- jobs: مهام دورية خاصة بالمجال إن وجدت.
- tests: النجاح والفشل والتزامن والتكرار والصلاحيات.

ليس مطلوباً إنشاء كل هذه الملفات إذا كانت الوحدة صغيرة؛ الهدف فصل المسؤوليات وليس زيادة عدد الملفات.

## بوابات البناء
- A: مواصفات معتمدة لكل ميزة.
- B: مخطط بيانات ومهاجرات قابلة للتحقق.
- C: اختبارات وحدة ومتكاملة قبل الدمج.
- D: اختبار التوافق بين الوحدات.
- E: مطابقة البيانات وخطة نقل تجريبية.
- F: موافقة صريحة على الإطلاق.

## اعتبارات Cloudflare
- الحفاظ على Cron واحد كل دقيقة ما لم تثبت الحاجة إلى تغيير.
- عدم إضافة polling أو مهام مجدولة جديدة دون مبرر.
- تجميع D1 operations عند إمكان الحفاظ على ذرية صحيحة.
- قياس D1 reads/writes وWorker invocations وCPU وطلبات Telegram والمصادر الخارجية.
- لا cache للرصيد أو السعر على نحو يغير صحة الحساب؛ cache الإعدادات فقط مع سياسة invalidation محددة.
- استكمال المهام عبر durable state لا بذاكرة isolate.

## استراتيجية الانتقال
- لا نبدل src/index.js دفعة واحدة.
- نبني النواة ثم نرحّل مجالاً واحداً في كل مرة خلف عقود ثابتة.
- خلال الانتقال، لكل ميزة مصدر تنفيذ واحد فقط لمنع التنفيذ المزدوج.
- نقارن نتائج النسخة الجديدة بالقديمة على بيانات اختبار اصطناعية/منزوعة الحساسية.
- لا تستخدم قاعدة الإنتاج للاختبارات.