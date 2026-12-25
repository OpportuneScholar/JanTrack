import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agent, freshCitizen, setupTestDb, teardownTestDb } from './helpers';

beforeAll(async () => {
  await setupTestDb();
}, 120000);

afterAll(async () => {
  await teardownTestDb();
});

describe('AI complaint analysis (keyword fallback, no Gemini key in tests)', () => {
  it('classifies a pothole complaint with the fallback analyzer and says so honestly', async () => {
    const { agent: citizen } = await freshCitizen('AI Tester', 'ai-tester');
    const res = await citizen.post('/api/ai/analyze').send({
      title: 'Large pothole on the main road',
      description: 'There is a very big pothole near the school gate. Two-wheelers are swerving around it and it is dangerous at night.',
    });
    expect(res.status).toBe(200);
    const analysis = res.body.analysis;
    expect(analysis.source).toBe('fallback'); // no GEMINI_API_KEY is set in the test environment
    expect(analysis.categoryName).toBe('Road Damage & Potholes');
    expect(['high', 'medium', 'low']).toContain(analysis.suggestedPriority);
    expect(analysis.reasoning).toMatch(/fallback/i);
    expect(analysis.reasoning).toMatch(/not AI image understanding/i);
  });

  it('treats an open manhole as a high priority drainage issue', async () => {
    const { agent: citizen } = await freshCitizen('AI Manhole Tester', 'ai-manhole');
    const res = await citizen.post('/api/ai/analyze').send({
      title: 'Open manhole on the road',
      description: 'A manhole cover is missing on the road near the market. An open manhole is dangerous for children and vehicles at night.',
    });
    expect(res.status).toBe(200);
    const analysis = res.body.analysis;
    expect(analysis.source).toBe('fallback');
    expect(analysis.categoryName).toBe('Drainage & Sewage');
    expect(analysis.suggestedPriority).toBe('high');
    expect(analysis.suggestedDepartment).toBeTruthy();
  });

  it('validates the input and requires authentication', async () => {
    const { agent: citizen } = await freshCitizen('AI Validator', 'ai-validator');
    const shortTitle = await citizen.post('/api/ai/analyze').send({ title: 'ab', description: 'This description is long enough to pass validation.' });
    expect(shortTitle.status).toBe(400);

    const anon = await agent().post('/api/ai/analyze').send({
      title: 'Garbage pile',
      description: 'Garbage has not been collected for a week near the park entrance.',
    });
    expect(anon.status).toBe(401);
  });

  it('classifies garbage and streetlight complaints into their categories', async () => {
    const { agent: citizen } = await freshCitizen('AI Multi Tester', 'ai-multi');
    const garbage = await citizen.post('/api/ai/analyze').send({
      title: 'Garbage not collected',
      description: 'The dustbin on our street is overflowing and garbage has not been collected for several days.',
    });
    expect(garbage.status).toBe(200);
    expect(garbage.body.analysis.categoryName).toBe('Garbage & Sanitation');

    const light = await citizen.post('/api/ai/analyze').send({
      title: 'Streetlight not working',
      description: 'The street light near the bus stop has been dark for a week and the pole wire looks loose.',
    });
    expect(light.status).toBe(200);
    expect(light.body.analysis.categoryName).toBe('Streetlights & Electrical');
  });
});
