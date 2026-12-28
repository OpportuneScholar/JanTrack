import { createHash, createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { geminiEnabled, env } from '../config/env';
import { Category } from '../models/Category';
import type { Priority, Severity } from '../utils/constants';

export interface AiAnalysis {
  source: 'gemini' | 'fallback';
  categoryId: string | null;
  categoryName: string;
  suggestedDepartment: string;
  suggestedPriority: Priority;
  severity: Severity;
  summary: string;
  improvedTitle: string;
  improvedDescription: string;
  confidence: number;
  reasoning: string;
}

export interface AiInput {
  title: string;
  description: string;
  area?: string;
  district?: string;
  state?: string;
  pincode?: string;
  address?: string;
  image?: { buffer: Buffer; mimetype: string };
}

const aiAnalysisSchema = z.object({
  source: z.enum(['gemini', 'fallback']),
  categoryId: z.string().nullable(),
  categoryName: z.string().max(120),
  suggestedDepartment: z.string().max(120),
  suggestedPriority: z.enum(['high', 'medium', 'low']),
  severity: z.enum(['minor', 'moderate', 'major', 'critical']),
  summary: z.string().max(800),
  improvedTitle: z.string().max(140),
  improvedDescription: z.string().max(2500),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().max(1000),
});

const aiAttestationSecret = createHmac('sha256', env.jwtSecret)
  .update('jantrack:complaint-ai-attestation:v1')
  .digest();

function normalizeAttestationText(value?: string): string {
  return String(value || '').replace(/\\s+/g, ' ').trim();
}

function aiInputFingerprint(input: AiInput): string {
  const imageHash = input.image
    ? createHash('sha256').update(input.image.buffer).digest('hex')
    : null;
  const canonical = {
    title: normalizeAttestationText(input.title),
    description: normalizeAttestationText(input.description),
    address: normalizeAttestationText(input.address),
    area: normalizeAttestationText(input.area),
    district: normalizeAttestationText(input.district),
    state: normalizeAttestationText(input.state),
    pincode: normalizeAttestationText(input.pincode),
    imageHash,
    imageMimeType: input.image?.mimetype || null,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/**
 * Signs server-produced AI output. The fingerprint is bound to the final
 * title/description shown in the form, the selected location, and the first
 * uploaded image so client edits or forged metadata cannot be persisted.
 */
export function createAiAttestation(userId: string, input: AiInput, analysis: AiAnalysis): string {
  const boundInput: AiInput = {
    ...input,
    title: analysis.improvedTitle,
    description: analysis.improvedDescription,
  };
  return jwt.sign(
    {
      purpose: 'complaint_ai_analysis',
      fingerprint: aiInputFingerprint(boundInput),
      analysis,
    },
    aiAttestationSecret,
    {
      expiresIn: '15m',
      issuer: 'jantrack-api',
      audience: 'jantrack-ai-analysis',
      subject: userId,
    }
  );
}

/** Returns null for expired, edited, cross-user, or client-forged analysis. */
export function verifyAiAttestation(
  token: string,
  userId: string,
  input: AiInput
): { analysis: AiAnalysis; analyzedAt: Date } | null {
  if (!token || token.length > 12000) return null;
  try {
    const payload = jwt.verify(token, aiAttestationSecret, {
      issuer: 'jantrack-api',
      audience: 'jantrack-ai-analysis',
    }) as jwt.JwtPayload & { purpose?: string; fingerprint?: string; analysis?: unknown };
    if (
      payload.sub !== userId ||
      payload.purpose !== 'complaint_ai_analysis' ||
      payload.fingerprint !== aiInputFingerprint(input)
    ) return null;
    const parsed = aiAnalysisSchema.safeParse(payload.analysis);
    if (!parsed.success) return null;
    return {
      analysis: parsed.data,
      analyzedAt: new Date(Number(payload.iat || Math.floor(Date.now() / 1000)) * 1000),
    };
  } catch {
    return null;
  }
}

interface CategoryInfo {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  basePriority: Priority;
  departmentName: string;
}

const geminiSchema = z.object({
  category: z.string().min(1).max(120),
  suggested_department: z.string().max(120).optional().default(''),
  suggested_priority: z.enum(['high', 'medium', 'low']),
  severity: z.enum(['minor', 'moderate', 'major', 'critical']),
  summary: z.string().min(1).max(800),
  improved_title: z.string().min(1).max(140),
  improved_description: z.string().min(1).max(2500),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().min(1).max(1000),
});

async function loadCategories(): Promise<CategoryInfo[]> {
  const cats = await Category.find({ isActive: true }).populate('department', 'name').lean();
  return cats.map((c: any) => ({
    id: String(c._id),
    name: c.name,
    description: c.description || '',
    keywords: Array.isArray(c.keywords) ? c.keywords : [],
    basePriority: (c.basePriority as Priority) || 'medium',
    departmentName: c.department?.name || 'Municipal Engineering',
  }));
}

const HIGH_PATTERNS: RegExp[] = [
  /open\s+manhole/,
  /manhole\s+(is\s+)?(open|uncovered|missing)/,
  /missing\s+(manhole\s+)?cover/,
  /live\s+(electric(al)?\s+)?wire/,
  /exposed\s+(electric(al)?\s+)?wire/,
  /hanging\s+(electric\s+)?wire/,
  /sparking/,
  /transformer\s+(blast|fire|spark|leak)/,
  /road\s+(cave[- ]?in|collapse|sinkhole)/,
  /sinkhole/,
  /bridge\s+(collapse|damage)/,
  /building\s+collapse/,
  /wall\s+collapse/,
  /major\s+sewage/,
  /sewage\s+overflow/,
  /sewer\s+overflow/,
  /deep\s+pothole/,
  /dangerous\s+pothole/,
  /dangerous\s+road/,
  /electric\s+shock/,
  /fire\s+hazard/,
  /injur(y|ed|ies)/,
  /child\s+(fell|fall|drowned)/,
  /accident/,
];

const MEDIUM_PATTERNS: RegExp[] = [
  /pothole/,
  /road\s+(damage|broken|repair|crack)/,
  /street\s*light|streetlight/,
  /garbage|trash|waste|dump/,
  /water\s+(supply|shortage|leak|leakage|pipe|disruption)/,
  /pipeline\s+leak/,
  /broken\s+(pipe|footpath|pavement|sidewalk|drain)/,
  /drain(age)?\s+(block|clog|overflow|choke)/,
  /overflow/,
  /no\s+water/,
  /leaking/,
  /damaged\s+(road|footpath|pavement|sign|bench|railing)/,
];

const CRITICAL_EXTRA = /open\s+manhole|live\s+wire|collapse|sinkhole|transformer\s+(blast|fire)|fire|drown/;

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function firstSentence(text: string, max = 220): string {
  const clean = normalize(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 80 ? lastSpace : max)}...`;
}

function titleCaseFirst(text: string): string {
  const t = text.trim();
  if (!t) return t;
  return t[0].toUpperCase() + t.slice(1);
}

function matchKeyword(text: string, keyword: string): boolean {
  const k = keyword.toLowerCase().trim();
  if (!k) return false;
  if (k.length <= 3) {
    return new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);
  }
  return text.includes(k);
}

/** Rule-based analysis used when Gemini is not configured or fails. Never invents facts. */
export async function fallbackAnalysis(input: AiInput, reasonPrefix?: string): Promise<AiAnalysis> {
  const categories = await loadCategories();
  const text = `${input.title} ${input.description}`.toLowerCase();

  let best: CategoryInfo | null = null;
  let bestScore = 0;
  let bestMatched: string[] = [];
  for (const cat of categories) {
    let score = 0;
    const matched: string[] = [];
    for (const kw of cat.keywords) {
      if (matchKeyword(text, kw)) {
        score += kw.length <= 4 ? 1 : Math.min(3, kw.length / 4);
        matched.push(kw);
      }
    }
    // Also match words from the category name itself.
    for (const word of cat.name.toLowerCase().split(/[^a-z]+/)) {
      if (word.length >= 4 && matchKeyword(text, word) && !matched.includes(word)) {
        score += 1;
        matched.push(word);
      }
    }
    if (score > bestScore) {
      best = cat;
      bestScore = score;
      bestMatched = matched;
    }
  }

  if (!best) {
    best =
      categories.find((c) => c.name.toLowerCase().startsWith('other')) ||
      categories[categories.length - 1] ||
      null;
  }

  const highMatched = HIGH_PATTERNS.find((p) => p.test(text));
  const mediumMatched = MEDIUM_PATTERNS.find((p) => p.test(text));
  let priority: Priority;
  let priorityReason: string;
  if (highMatched) {
    priority = 'high';
    priorityReason = 'safety-related keywords were found in the description';
  } else if (mediumMatched) {
    priority = 'medium';
    priorityReason = 'the complaint describes a public service problem that needs attention';
  } else {
    priority = best?.basePriority || 'medium';
    priorityReason = 'no urgent keywords were found, so the category default is used';
  }

  const severity: Severity =
    priority === 'high'
      ? CRITICAL_EXTRA.test(text)
        ? 'critical'
        : 'major'
      : priority === 'medium'
        ? 'moderate'
        : 'minor';

  const categoryName = best?.name || 'Other Public Issue';
  const departmentName = best?.departmentName || 'Municipal Engineering';
  const locationHint = normalize(input.area || '');
  const rawTitle = normalize(input.title);
  let improvedTitle = titleCaseFirst(rawTitle);
  if (improvedTitle.length > 110) improvedTitle = `${improvedTitle.slice(0, 107)}...`;
  if (improvedTitle.length < 18 && locationHint) {
    improvedTitle = `${improvedTitle} near ${locationHint}`.slice(0, 110);
  }

  const confidence = best && bestScore > 0 ? Math.min(0.62, 0.4 + bestScore * 0.05) : 0.3;
  const matchedText = bestMatched.length > 0 ? bestMatched.slice(0, 5).map((m) => `"${m}"`).join(', ') : 'no strong category keyword';

  const reasoning =
    `${reasonPrefix ? `${reasonPrefix} ` : ''}Keyword-based analysis matched ${matchedText} for category "${categoryName}" ` +
    `(department: ${departmentName}). Priority is ${priority} because ${priorityReason}. ` +
    `This result comes from rule-based fallback logic, not AI image understanding.`;

  return {
    source: 'fallback',
    categoryId: best?.id || null,
    categoryName,
    suggestedDepartment: departmentName,
    suggestedPriority: priority,
    severity,
    summary: firstSentence(input.description),
    improvedTitle,
    improvedDescription: normalize(input.description),
    confidence: Number(confidence.toFixed(2)),
    reasoning,
  };
}

async function geminiAnalysis(input: AiInput, categories: CategoryInfo[]): Promise<AiAnalysis> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const categoryList = categories
      .map((c) => `- "${c.name}" (department: ${c.departmentName}): ${c.description}. Keywords: ${c.keywords.slice(0, 8).join(', ')}`)
      .join('\n');

    const prompt = `You are the complaint triage assistant for JanTrack, a civic complaint platform.
Analyse the citizen complaint below and return ONLY a JSON object.

ALLOWED CATEGORIES (you MUST pick exactly one name from this list):
${categoryList}

PRIORITY RULES:
- "high": open manholes, live or exposed electrical wires, sparking, transformer fire, serious road hazards (deep potholes, cave-in, sinkhole), major sewage overflow, dangerous infrastructure damage, risk of injury.
- "medium": moderate potholes, broken streetlights, garbage accumulation, water supply disruption or leakage, blocked drains, damaged public property that is not an immediate danger.
- "low": minor cosmetic problems and non-urgent maintenance requests.
Use the uploaded photo as supporting evidence when present.

STRICT RULES:
- Never invent facts, names, places, measurements or events that are not present in the complaint or visible in the photo.
- improved_title and improved_description must only rephrase and clarify what the citizen wrote. Do not add new facts.
- category must be one of the allowed category names exactly.
- confidence is a number between 0 and 1 that shows how sure you are about the category.
- reasoning is a short explanation that mentions what text or image evidence you used.

COMPLAINT:
Title: ${input.title}
Description: ${input.description}
Reported area: ${[input.address, input.area, input.district, input.state, input.pincode].filter(Boolean).join(', ') || 'Not provided'}

JSON FORMAT:
{"category":"<allowed category name>","suggested_department":"<department>","suggested_priority":"high|medium|low","severity":"minor|moderate|major|critical","summary":"<one or two sentence summary using only given facts>","improved_title":"<max 110 characters>","improved_description":"<clear restatement of the citizen's description, no new facts>","confidence":0.0,"reasoning":"<short reasoning>"}`;

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (input.image) {
      parts.push({
        inline_data: {
          mime_type: input.image.mimetype,
          data: input.image.buffer.toString('base64'),
        },
      });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 1024, responseMimeType: 'application/json' },
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Gemini API returned ${response.status}: ${body.slice(0, 200)}`);
    }
    const data: any = await response.json();
    const text: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
    if (!text) throw new Error('Gemini returned an empty response.');

    const jsonText = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const raw = JSON.parse(jsonText);
    const parsed = geminiSchema.parse(raw);

    const allowedNames = categories.map((c) => c.name.toLowerCase());
    const idx = allowedNames.indexOf(parsed.category.trim().toLowerCase());
    if (idx === -1) {
      throw new Error(`Gemini returned an unknown category: ${parsed.category}`);
    }
    const cat = categories[idx];

    return {
      source: 'gemini',
      categoryId: cat.id,
      categoryName: cat.name,
      suggestedDepartment: cat.departmentName,
      suggestedPriority: parsed.suggested_priority,
      severity: parsed.severity,
      summary: normalize(parsed.summary),
      improvedTitle: normalize(parsed.improved_title).slice(0, 140),
      improvedDescription: normalize(parsed.improved_description).slice(0, 2500),
      confidence: Number(parsed.confidence.toFixed(2)),
      reasoning: normalize(parsed.reasoning),
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Analyses a complaint with Gemini (text + optional image) and validates the output.
 * Falls back to keyword logic when Gemini is not configured or fails.
 */
export async function analyzeComplaint(input: AiInput): Promise<AiAnalysis> {
  const categories = await loadCategories();
  if (geminiEnabled) {
    try {
      return await geminiAnalysis(input, categories);
    } catch (err: any) {
      // eslint-disable-next-line no-console
      console.warn('[ai] Gemini analysis failed; using fallback:', err?.message);
      return fallbackAnalysis(input, 'Gemini is currently unavailable, so the fallback analyzer was used.');
    }
  }
  return fallbackAnalysis(
    input,
    'Gemini API is not configured (GEMINI_API_KEY is empty), so the fallback analyzer was used.'
  );
}
