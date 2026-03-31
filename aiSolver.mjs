import fetch from 'node-fetch';

const OPENAI_BASE = process.env.OPENAI_API_BASE || 'https://api.openai.com/v1';
const OPENAI_KEY = process.env.OPENAI_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini';

async function callAI(messages, maxTokens = 120, temperature = 0.3, userApiKey = null) {
  const key = userApiKey || OPENAI_KEY;
  if (!key) throw new Error('No OPENAI_API_KEY');
  const res = await fetch(`${OPENAI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify({ model: AI_MODEL, messages, max_tokens: maxTokens, temperature })
  });
  if (!res.ok) {
    const errText = await res.text().then(t => t.slice(0, 400));
    if (res.status === 429 || errText.includes('quota') || errText.includes('billing')) {
      throw new Error(`QUOTA_EXCEEDED:${errText}`);
    }
    throw new Error(`AI API ${res.status}: ${errText}`);
  }
  const data = await res.json();
  return data.choices[0]?.message?.content?.trim() || '';
}

function buildProfileSummary(profile, lang = 'en') {
  if (!profile) return lang === 'en' ? 'No profile data - answer randomly but reasonably' : 'لا توجد بيانات - أجب بشكل عشوائي معقول';
  const fields = {
    age: 'Age', gender: 'Gender', marital_status: 'Marital Status',
    education_level: 'Education Level', employment_status: 'Employment Status',
    country: 'Country', city: 'City', nationality: 'Nationality',
    annual_income_before_tax: 'Annual Income', work_field: 'Work Field',
    profession: 'Profession', family_size: 'Family Size', children_count: 'Number of Children',
    hobbies: 'Hobbies', diet_type: 'Diet Type', phone_type: 'Phone Type',
    health_status: 'Health Status', smokes: 'Smoking', owns_car: 'Owns Car',
    prefers_online: 'Prefers Online Shopping', ethnicity: 'Ethnicity',
    housing: 'Housing Type', pets: 'Pets', income_range: 'Income Range',
    name: 'Name', email: 'Email'
  };
  return Object.entries(fields)
    .filter(([k]) => profile[k])
    .map(([k, label]) => `${label}: ${profile[k]}`)
    .join('\n') || 'Empty profile - answer randomly but reasonably';
}

export async function analyzeQuestion(questionText, options, profile, lang = 'en', userApiKey = null) {
  if (!OPENAI_KEY && !userApiKey) return { type: 'uncertain', answer: null, error: 'No AI key' };

  const profileSummary = buildProfileSummary(profile, lang);
  const hasOptions = options && options.length > 0;

  const prompt = `You are a real human filling out an online survey. Based on the profile below, answer the question naturally.

PROFILE:
${profileSummary}

QUESTION: ${questionText}
${hasOptions ? `OPTIONS:\n${options.map((o, i) => `${i + 1}. ${o}`).join('\n')}` : '(open text question)'}

RULES:
- If options exist, reply with ONLY the option number (e.g. "2")
- If open text, reply with a SHORT natural answer (1-10 words)
- If the question is a CAPTCHA or requires human verification, reply: CAPTCHA
- If the question is too ambiguous, reply: UNCERTAIN
- Do NOT explain. Just the answer.

ANSWER:`;

  try {
    const answer = await callAI([{ role: 'user', content: prompt }], 80, 0.25, userApiKey);
    if (/CAPTCHA/i.test(answer)) return { type: 'captcha', answer: null };
    if (/UNCERTAIN/i.test(answer)) return { type: 'uncertain', answer: null };

    const numMatch = answer.match(/^(\d+)/);
    if (numMatch && hasOptions) {
      const idx = parseInt(numMatch[1]) - 1;
      if (idx >= 0 && idx < options.length) return { type: 'choice', answer: options[idx], index: idx };
      return { type: 'choice', answer: options[0], index: 0 };
    }
    return { type: 'text', answer: answer.slice(0, 200) };
  } catch (err) {
    console.error('[analyzeQuestion]', err.message);
    if (hasOptions) return { type: 'choice', answer: options[0], index: 0 };
    return { type: 'text', answer: 'N/A' };
  }
}

export async function generateAIProfile(hints = '', userApiKey = null) {
  if (!OPENAI_KEY && !userApiKey) throw new Error('No OPENAI_API_KEY configured');

  const prompt = `Generate a realistic, detailed, fictional survey respondent profile in JSON.
The profile should be believable and consistent. Vary demographics naturally.
${hints ? `User hints: ${hints}` : ''}

Return ONLY a JSON object with these fields:
{
  "name": "Full Name",
  "age": 25,
  "gender": "Male/Female",
  "marital_status": "Single/Married/Divorced/Widowed",
  "education_level": "High School/Bachelor/Master/PhD/Some College/Trade School",
  "employment_status": "Employed Full-time/Part-time/Self-Employed/Unemployed/Student/Retired",
  "profession": "Job title",
  "work_field": "Industry sector",
  "country": "Country",
  "city": "City",
  "nationality": "Nationality",
  "ethnicity": "Ethnic background",
  "annual_income_before_tax": "Income range e.g. $30,000 - $45,000",
  "income_range": "Low/Middle/Upper-Middle/High",
  "family_size": 3,
  "children_count": 1,
  "housing": "Own/Rent/With Parents",
  "hobbies": "comma-separated list of 3-5 hobbies",
  "diet_type": "Omnivore/Vegetarian/Vegan/Pescatarian/Halal/Kosher",
  "phone_type": "iPhone/Android/Samsung/Other",
  "health_status": "Excellent/Good/Fair/Poor",
  "smokes": "Yes/No/Former Smoker",
  "owns_car": "Yes/No",
  "pets": "None/Dog/Cat/Multiple Pets",
  "prefers_online": "Yes/No/Sometimes",
  "email": "realistic.email@example.com"
}`;

  const raw = await callAI([{ role: 'user', content: prompt }], 800, 0.9, userApiKey);
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('AI did not return valid JSON');
  return JSON.parse(match[0]);
}

export function isCaptchaElement(elementText, elementType) {
  const keywords = ['captcha', 'recaptcha', 'hcaptcha', 'verify', 'robot', 'human verification'];
  return keywords.some(kw => (elementText + ' ' + elementType).toLowerCase().includes(kw));
}
