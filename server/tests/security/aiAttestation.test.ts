import { describe, expect, it } from 'vitest';
import {
  createAiAttestation,
  verifyAiAttestation,
  type AiAnalysis,
  type AiInput,
} from '../../src/services/ai';

const originalInput: AiInput = {
  title: 'Open manhole near market',
  description: 'An uncovered manhole is creating a serious safety risk near the market entrance.',
  address: 'Market Road',
  area: 'Aliganj',
  district: 'Lucknow',
  state: 'Uttar Pradesh',
  pincode: '226024',
};

const analysis: AiAnalysis = {
  source: 'fallback',
  categoryId: '507f1f77bcf86cd799439011',
  categoryName: 'Drainage & Sewage',
  suggestedDepartment: 'Sewerage',
  suggestedPriority: 'high',
  severity: 'critical',
  summary: 'An uncovered manhole is reported near the market entrance.',
  improvedTitle: 'Open manhole near market',
  improvedDescription: 'An uncovered manhole is creating a serious safety risk near the market entrance.',
  confidence: 0.62,
  reasoning: 'Safety-related keywords were found in the description.',
};

function signedToken() {
  return createAiAttestation('citizen-1', originalInput, analysis);
}

function finalInput(): AiInput {
  return {
    ...originalInput,
    title: analysis.improvedTitle,
    description: analysis.improvedDescription,
  };
}

describe('complaint AI attestation', () => {
  it('accepts an untampered server-signed result for the same user and complaint', () => {
    const result = verifyAiAttestation(signedToken(), 'citizen-1', finalInput());
    expect(result?.analysis).toEqual(analysis);
    expect(result?.analyzedAt).toBeInstanceOf(Date);
  });

  it('rejects metadata when the complaint text is changed after analysis', () => {
    const changed = { ...finalInput(), description: 'A different complaint description.' };
    expect(verifyAiAttestation(signedToken(), 'citizen-1', changed)).toBeNull();
  });

  it('rejects a token issued to another citizen', () => {
    expect(verifyAiAttestation(signedToken(), 'citizen-2', finalInput())).toBeNull();
  });

  it('rejects a changed image or location', () => {
    const withImage = {
      ...finalInput(),
      image: { buffer: Buffer.from('original-image'), mimetype: 'image/png' },
    };
    const token = createAiAttestation('citizen-1', withImage, analysis);
    const changedImage = {
      ...withImage,
      image: { buffer: Buffer.from('changed-image'), mimetype: 'image/png' },
    };
    expect(verifyAiAttestation(token, 'citizen-1', changedImage)).toBeNull();
    expect(verifyAiAttestation(token, 'citizen-1', { ...withImage, area: 'Gomti Nagar' })).toBeNull();
  });

  it('rejects tampered tokens and client-invented tokens', () => {
    const token = signedToken();
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
    expect(verifyAiAttestation(tampered, 'citizen-1', finalInput())).toBeNull();
    expect(verifyAiAttestation('not-a-jwt', 'citizen-1', finalInput())).toBeNull();
  });
});
