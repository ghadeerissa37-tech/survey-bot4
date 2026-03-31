# 🤖 بوت حل الاستبيانات - Telegram Survey Bot

بوت تيليجرام يحل الاستبيانات تلقائياً باستخدام الذكاء الاصطناعي ومحاكاة سلوك الإنسان.

---

## 🚀 خطوات التشغيل على Railway

### 1. رفع الكود على GitHub

1. أنشئ مستودعاً جديداً على GitHub (اسمه مثلاً `survey-bot`)
2. ارفع جميع ملفات هذا المجلد على المستودع

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/survey-bot.git
git push -u origin main
```

---

### 2. إنشاء مشروع على Railway

1. اذهب إلى [railway.app](https://railway.app) وسجّل الدخول
2. اضغط **"New Project"**
3. اختر **"Deploy from GitHub repo"**
4. اختر مستودعك `survey-bot`
5. Railway سيكتشف الـ `Dockerfile` تلقائياً

---

### 3. إعداد المتغيرات البيئية (Environment Variables)

في Railway، اذهب إلى **Variables** وأضف:

| المتغير | القيمة |
|---------|--------|
| `BOT_TOKEN` | توكن البوت من @BotFather |
| `ADMIN_ID` | الـ ID الخاص بك |
| `OPENAI_API_KEY` | مفتاح OpenAI API |
| `AI_MODEL` | `gpt-4o-mini` (اختياري) |
| `CHROME_PATH` | `/usr/bin/chromium` (تلقائي من Dockerfile) |
| `SKIP_CHROME_INSTALL` | `true` (تلقائي من Dockerfile) |

---

### 4. نشر البوت

Railway سيبدأ البناء والنشر تلقائياً. انتظر حتى يظهر **"Active"** ✅

---

## 💻 التشغيل المحلي (للاختبار)

```bash
# 1. تثبيت المكتبات
npm install

# 2. إنشاء ملف .env
cp .env.example .env
# عدّل الملف وأضف التوكن والـ ID ومفتاح OpenAI

# 3. تشغيل البوت
npm start
```

---

## 📱 كيفية استخدام البوت

| الأمر | الوصف |
|-------|--------|
| أرسل رابطاً | يبدأ حل الاستبيان مباشرة |
| 👤 الملف الشخصي | إعداد معلوماتك |
| 🌐 البروكسي | إضافة وفحص البروكسي |
| 📊 الاستبيانات النشطة | عرض الاستبيانات الجارية |

---

## 🛡️ أنظمة الحماية المدمجة

- ✅ إخفاء علامات الأتمتة (Stealth mode)
- ✅ تأخيرات عشوائية تشبه الإنسان
- ✅ محاكاة حركة الماوس البشرية
- ✅ User-Agent حقيقي
- ✅ دعم البروكسي (HTTP/SOCKS4/SOCKS5)
- ✅ إشعار عند الكابتشا للحل اليدوي

---

## 📂 هيكل المشروع

```
.
├── src/
│   ├── bot.mjs           ← البوت الرئيسي
│   ├── surveySolver.mjs  ← محرك حل الاستبيانات
│   ├── aiSolver.mjs      ← محلل الأسئلة بالذكاء الاصطناعي
│   ├── profile.mjs       ← إدارة الملف الشخصي
│   └── proxy.mjs         ← إدارة البروكسي
├── data/                 ← بيانات المستخدم (تلقائي)
├── scripts/
│   └── install-chrome.mjs
├── Dockerfile            ← للنشر على Railway
├── railway.json          ← إعدادات Railway
├── package.json
├── .env.example          ← نموذج متغيرات البيئة
└── .gitignore
```

---

## ⚠️ ملاحظات مهمة

- احصل على مفتاح OpenAI من [platform.openai.com](https://platform.openai.com/api-keys)
- الاستخدام يكلف نقاطاً من حسابك في OpenAI (gpt-4o-mini رخيص جداً)
- البيانات تُحفظ داخل السيرفر في مجلد `data/`
