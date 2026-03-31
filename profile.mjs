import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILES_FILE = path.join(__dirname, 'data', 'profiles.json');

export function ensureDataDir() {
  const dir = path.dirname(PROFILES_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(PROFILES_FILE)) fs.writeFileSync(PROFILES_FILE, '{}');
}

export function loadProfiles() {
  ensureDataDir();
  try { return JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf-8')); }
  catch { return {}; }
}

export function saveProfiles(profiles) {
  ensureDataDir();
  fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2));
}

export function getProfile(userId) {
  const profiles = loadProfiles();
  return profiles[userId] || createDefaultProfile();
}

export function saveProfile(userId, profile) {
  const profiles = loadProfiles();
  profiles[userId] = profile;
  saveProfiles(profiles);
}

export function createDefaultProfile() {
  return {
    name:'', age:'', birthdate:'', gender:'', marital_status:'', family_size:'',
    children_count:'', children_ages:'', nationality:'', country:'', city:'', postal_code:'',
    residence_type:'', ownership:'', building_type:'', rooms_count:'', cars_count:'',
    car_types:'', has_pets:'', pet_types:'', pets_count:'',
    annual_income_before_tax:'', annual_income_after_tax:'', family_income_before_tax:'',
    family_income_after_tax:'', income_sources:'', has_investments:'', investment_types:'',
    manages_family_budget:'',
    education_level:'', specialization:'', institution_name:'', currently_studying:'',
    taking_courses:'', development_areas:'',
    employment_status:'', profession:'', job_title:'', career_level:'', work_field:'',
    company_name:'', company_size:'', years_experience:'', has_subordinates:'',
    subordinates_count:'', works_remotely:'',
    phone_type:'', os_type:'', changes_phone_periodically:'', computer_type:'',
    has_tablet:'', has_smart_home:'', smart_devices:'', internet_speed:'', internet_provider:'',
    is_purchase_responsible:'', shopping_frequency:'', shopping_places:'', prefers_online:'',
    favorite_websites:'', monthly_shopping_budget:'', cares_about_brands:'', purchase_factors:'',
    diet_type:'', meals_per_day:'', orders_food_outside:'', food_orders_per_week:'',
    favorite_cuisines:'', follows_diet:'',
    hobbies:'', interests:'', favorite_sport:'', sports_per_week:'', watches_tv:'',
    daily_tv_hours:'', favorite_platforms:'', favorite_content:'',
    trips_per_year:'', travel_reasons:'', favorite_destinations:'', travels_for_work:'', travel_budget:'',
    owns_car:'', total_cars:'', car_model:'', car_year:'', plans_to_buy_car:'',
    health_status:'', has_health_insurance:'', insurance_type:'', exercises:'', smokes:'', drinks_alcohol:'',
    daily_internet_hours:'', main_apps:'', uses_social_media:'', social_platforms:'',
    watches_ads:'', interacts_with_ads:'',
    tech_interest:'', env_interest:'', political_interest:'', follows_news:'', news_sources:'',
    works_in_marketing:'', relatives_in_marketing:'', participated_in_surveys:'',
    monthly_surveys:'', joins_product_testing:'', extra_info:''
  };
}

export const PROFILE_FIELDS = [
  { key:'name', label:'الاسم (اختياري)', section:'🧾 البيانات الشخصية الأساسية', type:'text', optional:true },
  { key:'age', label:'العمر', section:'🧾 البيانات الشخصية الأساسية', type:'number' },
  { key:'birthdate', label:'تاريخ الميلاد', section:'🧾 البيانات الشخصية الأساسية', type:'date' },
  { key:'gender', label:'الجنس', section:'🧾 البيانات الشخصية الأساسية', type:'choice', choices:['ذكر','أنثى'] },
  { key:'marital_status', label:'الحالة الاجتماعية', section:'🧾 البيانات الشخصية الأساسية', type:'choice', choices:['أعزب','متزوج','مطلق','أرمل'] },
  { key:'family_size', label:'عدد أفراد الأسرة', section:'🧾 البيانات الشخصية الأساسية', type:'number' },
  { key:'children_count', label:'عدد الأطفال', section:'🧾 البيانات الشخصية الأساسية', type:'number' },
  { key:'children_ages', label:'أعمار الأطفال', section:'🧾 البيانات الشخصية الأساسية', type:'text' },
  { key:'nationality', label:'الجنسية', section:'🧾 البيانات الشخصية الأساسية', type:'text' },
  { key:'country', label:'الدولة', section:'🧾 البيانات الشخصية الأساسية', type:'text' },
  { key:'city', label:'المدينة', section:'🧾 البيانات الشخصية الأساسية', type:'text' },
  { key:'postal_code', label:'الرمز البريدي', section:'🧾 البيانات الشخصية الأساسية', type:'text' },
  { key:'residence_type', label:'نوع السكن', section:'🏠 السكن ونمط الحياة', type:'text' },
  { key:'ownership', label:'ملكية السكن', section:'🏠 السكن ونمط الحياة', type:'choice', choices:['مملوك','إيجار'] },
  { key:'building_type', label:'نوع المبنى', section:'🏠 السكن ونمط الحياة', type:'choice', choices:['فيلا','شقة','منزل مستقل','غيره'] },
  { key:'rooms_count', label:'عدد الغرف', section:'🏠 السكن ونمط الحياة', type:'number' },
  { key:'cars_count', label:'عدد السيارات', section:'🏠 السكن ونمط الحياة', type:'number' },
  { key:'car_types', label:'نوع السيارات', section:'🏠 السكن ونمط الحياة', type:'text' },
  { key:'has_pets', label:'هل لديك حيوانات أليفة؟', section:'🏠 السكن ونمط الحياة', type:'choice', choices:['نعم','لا'] },
  { key:'pet_types', label:'نوع الحيوانات الأليفة', section:'🏠 السكن ونمط الحياة', type:'text' },
  { key:'pets_count', label:'عدد الحيوانات الأليفة', section:'🏠 السكن ونمط الحياة', type:'number' },
  { key:'annual_income_before_tax', label:'الدخل السنوي قبل الضرائب', section:'💰 الدخل والوضع المالي', type:'choice', choices:['أقل من 10,000$','10,000-25,000$','25,000-50,000$','50,000-75,000$','75,000-100,000$','أكثر من 100,000$'] },
  { key:'annual_income_after_tax', label:'الدخل السنوي بعد الضرائب', section:'💰 الدخل والوضع المالي', type:'choice', choices:['أقل من 10,000$','10,000-25,000$','25,000-50,000$','50,000-75,000$','75,000-100,000$','أكثر من 100,000$'] },
  { key:'family_income_before_tax', label:'دخل الأسرة السنوي قبل الضرائب', section:'💰 الدخل والوضع المالي', type:'choice', choices:['أقل من 20,000$','20,000-50,000$','50,000-100,000$','أكثر من 100,000$'] },
  { key:'family_income_after_tax', label:'دخل الأسرة السنوي بعد الضرائب', section:'💰 الدخل والوضع المالي', type:'choice', choices:['أقل من 20,000$','20,000-50,000$','50,000-100,000$','أكثر من 100,000$'] },
  { key:'income_sources', label:'مصادر الدخل', section:'💰 الدخل والوضع المالي', type:'text' },
  { key:'has_investments', label:'هل لديك استثمارات؟', section:'💰 الدخل والوضع المالي', type:'choice', choices:['نعم','لا'] },
  { key:'investment_types', label:'نوع الاستثمارات', section:'💰 الدخل والوضع المالي', type:'text' },
  { key:'manages_family_budget', label:'هل تدير ميزانية الأسرة؟', section:'💰 الدخل والوضع المالي', type:'choice', choices:['نعم','لا'] },
  { key:'education_level', label:'المستوى التعليمي', section:'🎓 التعليم والتطوير', type:'choice', choices:['ابتدائي','إعدادي','ثانوي','دبلوم','بكالوريوس','ماجستير','دكتوراه'] },
  { key:'specialization', label:'التخصص', section:'🎓 التعليم والتطوير', type:'text' },
  { key:'institution_name', label:'اسم المؤسسة التعليمية', section:'🎓 التعليم والتطوير', type:'text', optional:true },
  { key:'currently_studying', label:'هل تدرس حاليًا؟', section:'🎓 التعليم والتطوير', type:'choice', choices:['نعم','لا'] },
  { key:'taking_courses', label:'هل تأخذ دورات تدريبية؟', section:'🎓 التعليم والتطوير', type:'choice', choices:['نعم','لا'] },
  { key:'development_areas', label:'مجالات التطوير', section:'🎓 التعليم والتطوير', type:'text' },
  { key:'employment_status', label:'الحالة الوظيفية', section:'💼 الوضع الوظيفي', type:'choice', choices:['موظف بدوام كامل','موظف بدوام جزئي','أعمال حرة','صاحب عمل','طالب','متقاعد','عاطل'] },
  { key:'profession', label:'المهنة', section:'💼 الوضع الوظيفي', type:'text' },
  { key:'job_title', label:'المسمى الوظيفي', section:'💼 الوضع الوظيفي', type:'text' },
  { key:'career_level', label:'المستوى الوظيفي', section:'💼 الوضع الوظيفي', type:'choice', choices:['مبتدئ','متوسط','متقدم','مدير','مدير تنفيذي'] },
  { key:'work_field', label:'مجال العمل', section:'💼 الوضع الوظيفي', type:'text' },
  { key:'company_name', label:'اسم الشركة (اختياري)', section:'💼 الوضع الوظيفي', type:'text', optional:true },
  { key:'company_size', label:'حجم الشركة', section:'💼 الوضع الوظيفي', type:'choice', choices:['1-10','11-50','51-200','201-500','أكثر من 500'] },
  { key:'years_experience', label:'عدد سنوات الخبرة', section:'💼 الوضع الوظيفي', type:'choice', choices:['أقل من سنة','1-3 سنوات','3-5 سنوات','5-10 سنوات','أكثر من 10 سنوات'] },
  { key:'has_subordinates', label:'هل لديك موظفون تحت إدارتك؟', section:'💼 الوضع الوظيفي', type:'choice', choices:['نعم','لا'] },
  { key:'subordinates_count', label:'عددهم', section:'💼 الوضع الوظيفي', type:'number' },
  { key:'works_remotely', label:'هل تعمل عن بعد؟', section:'💼 الوضع الوظيفي', type:'choice', choices:['نعم','لا','أحيانًا'] },
  { key:'phone_type', label:'نوع الهاتف', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['iPhone','Samsung','Huawei','Xiaomi','Google Pixel','OnePlus','غيره'] },
  { key:'os_type', label:'نظام التشغيل', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['iOS','Android'] },
  { key:'changes_phone_periodically', label:'هل تغير هاتفك بشكل دوري؟', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['نعم','لا'] },
  { key:'computer_type', label:'نوع الكمبيوتر', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['ماك','ويندوز','لينكس','لا يوجد'] },
  { key:'has_tablet', label:'هل تمتلك جهاز لوحي؟', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['نعم','لا'] },
  { key:'has_smart_home', label:'هل تمتلك أجهزة ذكية منزلية؟', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['نعم','لا'] },
  { key:'smart_devices', label:'أنواع الأجهزة الذكية', section:'📱 التكنولوجيا والأجهزة', type:'text' },
  { key:'internet_speed', label:'سرعة الإنترنت', section:'📱 التكنولوجيا والأجهزة', type:'choice', choices:['أقل من 10 Mbps','10-50 Mbps','50-100 Mbps','أكثر من 100 Mbps'] },
  { key:'internet_provider', label:'مزود الخدمة', section:'📱 التكنولوجيا والأجهزة', type:'text' },
  { key:'is_purchase_responsible', label:'هل أنت مسؤول المشتريات في المنزل؟', section:'🛒 سلوك الشراء', type:'choice', choices:['نعم','لا','جزئياً'] },
  { key:'shopping_frequency', label:'عدد مرات التسوق شهريًا', section:'🛒 سلوك الشراء', type:'choice', choices:['1-2','3-5','6-10','أكثر من 10'] },
  { key:'shopping_places', label:'أماكن التسوق', section:'🛒 سلوك الشراء', type:'text' },
  { key:'prefers_online', label:'هل تفضل التسوق الإلكتروني؟', section:'🛒 سلوك الشراء', type:'choice', choices:['نعم','لا','كلاهما'] },
  { key:'favorite_websites', label:'أشهر المواقع التي تستخدمها', section:'🛒 سلوك الشراء', type:'text' },
  { key:'monthly_shopping_budget', label:'الميزانية الشهرية للتسوق', section:'🛒 سلوك الشراء', type:'choice', choices:['أقل من 100$','100-300$','300-500$','500-1000$','أكثر من 1000$'] },
  { key:'cares_about_brands', label:'هل تهتم بالعلامات التجارية؟', section:'🛒 سلوك الشراء', type:'choice', choices:['نعم','لا','أحيانًا'] },
  { key:'purchase_factors', label:'أهم العوامل عند الشراء', section:'🛒 سلوك الشراء', type:'text' },
  { key:'diet_type', label:'نوع النظام الغذائي', section:'🍔 العادات الغذائية', type:'choice', choices:['عادي','نباتي','نباتي صارم','خالي من الجلوتين','كيتو','غيره'] },
  { key:'meals_per_day', label:'عدد الوجبات يوميًا', section:'🍔 العادات الغذائية', type:'choice', choices:['1','2','3','أكثر من 3'] },
  { key:'orders_food_outside', label:'هل تطلب طعامًا من الخارج؟', section:'🍔 العادات الغذائية', type:'choice', choices:['نعم','لا'] },
  { key:'food_orders_per_week', label:'عدد مرات الطلب أسبوعيًا', section:'🍔 العادات الغذائية', type:'choice', choices:['نادرًا','1-2','3-5','يومياً'] },
  { key:'favorite_cuisines', label:'المطابخ المفضلة', section:'🍔 العادات الغذائية', type:'text' },
  { key:'follows_diet', label:'هل تتبع حمية غذائية؟', section:'🍔 العادات الغذائية', type:'choice', choices:['نعم','لا'] },
  { key:'hobbies', label:'الهوايات', section:'🧠 الهوايات والاهتمامات', type:'text' },
  { key:'interests', label:'الاهتمامات العامة', section:'🧠 الهوايات والاهتمامات', type:'text' },
  { key:'favorite_sport', label:'الرياضة المفضلة', section:'🧠 الهوايات والاهتمامات', type:'text' },
  { key:'sports_per_week', label:'عدد مرات ممارسة الرياضة أسبوعيًا', section:'🧠 الهوايات والاهتمامات', type:'choice', choices:['لا أمارس','1-2','3-4','5+'] },
  { key:'watches_tv', label:'هل تشاهد التلفاز؟', section:'🧠 الهوايات والاهتمامات', type:'choice', choices:['نعم','لا'] },
  { key:'daily_tv_hours', label:'عدد الساعات يوميًا', section:'🧠 الهوايات والاهتمامات', type:'choice', choices:['أقل من ساعة','1-2','2-4','أكثر من 4'] },
  { key:'favorite_platforms', label:'المنصات المفضلة', section:'🧠 الهوايات والاهتمامات', type:'text' },
  { key:'favorite_content', label:'نوع المحتوى المفضل', section:'🧠 الهوايات والاهتمامات', type:'text' },
  { key:'trips_per_year', label:'عدد مرات السفر سنويًا', section:'✈️ السفر والترفيه', type:'choice', choices:['لا أسافر','1-2','3-5','أكثر من 5'] },
  { key:'travel_reasons', label:'أسباب السفر', section:'✈️ السفر والترفيه', type:'text' },
  { key:'favorite_destinations', label:'الوجهات المفضلة', section:'✈️ السفر والترفيه', type:'text' },
  { key:'travels_for_work', label:'هل تسافر للعمل؟', section:'✈️ السفر والترفيه', type:'choice', choices:['نعم','لا'] },
  { key:'travel_budget', label:'متوسط ميزانية السفر', section:'✈️ السفر والترفيه', type:'choice', choices:['أقل من 500$','500-1,500$','1,500-3,000$','أكثر من 3,000$'] },
  { key:'owns_car', label:'هل تمتلك سيارة؟', section:'🚗 المركبات', type:'choice', choices:['نعم','لا'] },
  { key:'total_cars', label:'عدد السيارات', section:'🚗 المركبات', type:'number' },
  { key:'car_model', label:'نوع السيارة', section:'🚗 المركبات', type:'text' },
  { key:'car_year', label:'سنة الصنع', section:'🚗 المركبات', type:'text' },
  { key:'plans_to_buy_car', label:'هل تخطط لشراء سيارة؟', section:'🚗 المركبات', type:'choice', choices:['نعم','لا'] },
  { key:'health_status', label:'الحالة الصحية العامة', section:'🏥 الصحة والتأمين', type:'choice', choices:['ممتازة','جيدة','متوسطة','ضعيفة'] },
  { key:'has_health_insurance', label:'هل لديك تأمين صحي؟', section:'🏥 الصحة والتأمين', type:'choice', choices:['نعم','لا'] },
  { key:'insurance_type', label:'نوع التأمين', section:'🏥 الصحة والتأمين', type:'text' },
  { key:'exercises', label:'هل تمارس الرياضة؟', section:'🏥 الصحة والتأمين', type:'choice', choices:['نعم','لا','أحيانًا'] },
  { key:'smokes', label:'هل تدخن؟', section:'🏥 الصحة والتأمين', type:'choice', choices:['نعم','لا','أقلعت'] },
  { key:'drinks_alcohol', label:'هل تشرب الكحول؟', section:'🏥 الصحة والتأمين', type:'choice', choices:['نعم','لا','نادرًا'] },
  { key:'daily_internet_hours', label:'عدد ساعات استخدام الإنترنت يوميًا', section:'📊 سلوك الإنترنت والإعلام', type:'choice', choices:['أقل من ساعتين','2-4','4-6','6-8','أكثر من 8'] },
  { key:'main_apps', label:'أهم التطبيقات المستخدمة', section:'📊 سلوك الإنترنت والإعلام', type:'text' },
  { key:'uses_social_media', label:'هل تستخدم وسائل التواصل الاجتماعي؟', section:'📊 سلوك الإنترنت والإعلام', type:'choice', choices:['نعم','لا'] },
  { key:'social_platforms', label:'المنصات المستخدمة', section:'📊 سلوك الإنترنت والإعلام', type:'text' },
  { key:'watches_ads', label:'هل تشاهد الإعلانات؟', section:'📊 سلوك الإنترنت والإعلام', type:'choice', choices:['نعم','لا','أحيانًا'] },
  { key:'interacts_with_ads', label:'هل تتفاعل مع الإعلانات؟', section:'📊 سلوك الإنترنت والإعلام', type:'choice', choices:['نعم','لا','أحيانًا'] },
  { key:'tech_interest', label:'مدى اهتمامك بالتكنولوجيا', section:'💡 آراء وسلوكيات عامة', type:'choice', choices:['عالي جداً','عالي','متوسط','منخفض'] },
  { key:'env_interest', label:'مدى اهتمامك بالبيئة', section:'💡 آراء وسلوكيات عامة', type:'choice', choices:['عالي جداً','عالي','متوسط','منخفض'] },
  { key:'political_interest', label:'مدى اهتمامك بالسياسة', section:'💡 آراء وسلوكيات عامة', type:'choice', choices:['عالي جداً','عالي','متوسط','منخفض'] },
  { key:'follows_news', label:'هل تتابع الأخبار؟', section:'💡 آراء وسلوكيات عامة', type:'choice', choices:['نعم','لا','أحيانًا'] },
  { key:'news_sources', label:'مصادر الأخبار', section:'💡 آراء وسلوكيات عامة', type:'text' },
  { key:'works_in_marketing', label:'هل تعمل في: إعلان/تسويق/أبحاث سوق/إعلام؟', section:'🧾 معلومات إضافية', type:'choice', choices:['نعم','لا'] },
  { key:'relatives_in_marketing', label:'هل أحد أقاربك يعمل في هذه المجالات؟', section:'🧾 معلومات إضافية', type:'choice', choices:['نعم','لا'] },
  { key:'participated_in_surveys', label:'هل شاركت في استبيانات من قبل؟', section:'🧾 معلومات إضافية', type:'choice', choices:['نعم','لا'] },
  { key:'monthly_surveys', label:'عدد الاستبيانات التي تكملها شهريًا', section:'🧾 معلومات إضافية', type:'choice', choices:['1-5','5-10','10-20','أكثر من 20'] },
  { key:'joins_product_testing', label:'هل تنضم لبرامج تجريب المنتجات؟', section:'🧾 معلومات إضافية', type:'choice', choices:['نعم','لا'] },
  { key:'extra_info', label:'معلومات إضافية', section:'🧾 معلومات إضافية', type:'text', optional:true }
];

export function formatProfileForDisplay(profile) {
  let sections = {};
  for (const field of PROFILE_FIELDS) {
    if (!sections[field.section]) sections[field.section] = [];
    const val = profile[field.key] || '—';
    sections[field.section].push(`• ${field.label}: ${val}`);
  }
  let result = '📋 <b>ملفك الشخصي</b>\n\n';
  for (const [section, lines] of Object.entries(sections)) {
    result += `<b>${section}</b>\n${lines.join('\n')}\n\n`;
  }
  return result;
}

export function parseAutoProfile(text, profile) {
  const lines = text.split(/[\n،,]+/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    for (const field of PROFILE_FIELDS) {
      const patterns = [
        new RegExp(`${field.label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s*[:\\-=]\\s*(.+)`, 'i'),
        new RegExp(`${field.key}\\s*[:\\-=]\\s*(.+)`, 'i'),
      ];
      for (const pat of patterns) {
        const m = line.match(pat);
        if (m) { profile[field.key] = m[1].trim(); break; }
      }
    }
  }
  return profile;
}
