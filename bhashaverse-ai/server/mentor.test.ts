import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANGUAGE_MAP,
  SUPPORTED_LANGUAGES,
  buildMentorLanguageInstructions,
  buildMentorTurnPrompt,
  detectExplicitLanguageRequest,
  resolveResponseLanguage,
} from './mentor.ts';

test('LANGUAGE_MAP stays synchronized with all 15 supported languages', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 15);
  for (const lang of SUPPORTED_LANGUAGES) {
    assert.equal(LANGUAGE_MAP[lang.code], lang.label);
  }
});

test('explicit English request overrides Bhojpuri and Hindi preferences', () => {
  const cases = [
    'Explain Ohm’s Law in English.',
    'Please answer in English even though my app language is Bhojpuri.',
    'Don’t reply in Bhojpuri, reply in English.',
    'Not Bhojpuri, English please',
    'Bhojpuri mein nahi, English mein samjhao',
    'Translate from Bhojpuri to English',
    'English mein batao',
    'अंग्रेजी में समझाइए',
    'English',
    'Switch to English',
  ];

  for (const msg of cases) {
    const resolved = resolveResponseLanguage({
      message: msg,
      selectedLanguage: 'bho',
      bridgeLanguage: 'en',
    });
    assert.equal(resolved.code, 'en', `Expected 'en' for: ${msg}`);
    assert.equal(resolved.source, 'explicit_request', `Expected explicit_request for: ${msg}`);
    assert.equal(resolved.selectedPreferenceCode, 'bho');
  }
});

test('explicit Hindi request overrides English and Bhojpuri preferences', () => {
  const cases = [
    'Explain photosynthesis in Hindi',
    'Hindi mein samjhao',
    'हिन्दी में समझाइए',
    'हिंदी में जवाब दो',
    'Switch to Hindi please',
    'Not English, answer in Hindi',
    'Hindi please',
  ];

  for (const msg of cases) {
    const resolved = resolveResponseLanguage({
      message: msg,
      selectedLanguage: 'en',
      bridgeLanguage: 'en',
    });
    assert.equal(resolved.code, 'hi', `Expected 'hi' for: ${msg}`);
    assert.equal(resolved.source, 'explicit_request', `Expected explicit_request for: ${msg}`);
  }
});

test('explicit Bhojpuri request overrides English and Hindi preferences', () => {
  const cases = [
    'Explain gravity in Bhojpuri',
    'Bhojpuri mein likhi',
    'भोजपुरी में बताईं',
    'Switch to Bhojpuri',
    'Not Hindi, reply in Bhojpuri',
  ];

  for (const msg of cases) {
    const resolved = resolveResponseLanguage({
      message: msg,
      selectedLanguage: 'en',
      bridgeLanguage: 'en',
    });
    assert.equal(resolved.code, 'bho', `Expected 'bho' for: ${msg}`);
    assert.equal(resolved.source, 'explicit_request', `Expected explicit_request for: ${msg}`);
  }
});

test('explicit detection works uniformly for other supported languages', () => {
  assert.equal(detectExplicitLanguageRequest('Explain velocity in Tamil')?.code, 'ta');
  assert.equal(detectExplicitLanguageRequest('தமிழில் சொல்லுங்கள்')?.code, 'ta');
  assert.equal(detectExplicitLanguageRequest('বাংলায় বলুন')?.code, 'bn');
  assert.equal(detectExplicitLanguageRequest('Reply in Urdu')?.code, 'ur');
  assert.equal(detectExplicitLanguageRequest('मराठीत सांगा')?.code, 'mr');
  assert.equal(detectExplicitLanguageRequest('తెలుగులో చెప్పండి')?.code, 'te');
});

test('neutral questions fall back to currently selected preference (en, hi, bho)', () => {
  const neutralPrompts = [
    'Why does a ship float on water?',
    'Explain Ohm’s Law with an everyday example.',
    'Compare Hindi and English grammar rules.',
    'What is the Bhojpuri word for water?',
  ];

  for (const pref of ['en', 'hi', 'bho']) {
    for (const msg of neutralPrompts) {
      const resolved = resolveResponseLanguage({
        message: msg,
        selectedLanguage: pref,
        bridgeLanguage: 'en',
      });
      assert.equal(resolved.code, pref, `Expected fallback '${pref}' for: ${msg}`);
      assert.equal(resolved.source, 'selected_preference');
    }
  }
});

test('follow-up prompt and system instructions override earlier Bhojpuri history when English is requested', () => {
  const resolved = resolveResponseLanguage({
    message: 'Now explain the same idea in English with scientific terms.',
    selectedLanguage: 'bho',
    bridgeLanguage: 'en',
  });
  const sysRules = buildMentorLanguageInstructions(resolved);
  const turnPrompt = buildMentorTurnPrompt({
    history: 'Student: गुरुत्वाकर्षण का ह?\nBhasha Bot: गुरुत्वाकर्षण ऊ बल ह जे वस्तु के नीचे खींचेला।',
    message: 'Now explain the same idea in English with scientific terms.',
    resolved,
  });

  assert.equal(resolved.code, 'en');
  assert.equal(resolved.source, 'explicit_request');
  assert.match(sysRules, /MANDATORY LANGUAGE FOR THIS TURN: Respond in English/);
  assert.match(sysRules, /overrides both the saved language preference \(Bhojpuri \(भोजपुरी\)\)/);
  assert.match(sysRules, /Preserve standard scientific, mathematical, and programming terminology/);
  assert.doesNotMatch(sysRules, /experimental regional\/classical language tier/);
  assert.match(turnPrompt, /\[Required response language for this reply: English/);
});

test('switching selected preference away from Bhojpuri instructs Gemini to ignore earlier replies', () => {
  const resolved = resolveResponseLanguage({
    message: 'Give me one more example.',
    selectedLanguage: 'hi',
    bridgeLanguage: 'en',
  });
  const sysRules = buildMentorLanguageInstructions(resolved);
  const turnPrompt = buildMentorTurnPrompt({
    history: 'Student: बल क्या है?\nBhasha Bot: बल ऊ धक्का भा खिंचाव ह।',
    message: 'Give me one more example.',
    resolved,
  });

  assert.equal(resolved.code, 'hi');
  assert.equal(resolved.source, 'selected_preference');
  assert.match(sysRules, /Respond in Hindi \(हिन्दी\)/);
  assert.match(sysRules, /Ignore the language of any earlier assistant messages/);
  assert.match(sysRules, /bilingual technical terms in English/);
  assert.doesNotMatch(sysRules, /Bhojpuri|Sanskrit/);
  assert.match(turnPrompt, /\[Required response language for this reply: Hindi \(हिन्दी\)/);
});

test('experimental tier guidance applies only when effective response language is experimental', () => {
  const bhoResolved = resolveResponseLanguage({
    message: 'Tell me about inertia in Bhojpuri',
    selectedLanguage: 'en',
    bridgeLanguage: 'en',
  });
  const bhoRules = buildMentorLanguageInstructions(bhoResolved);
  assert.equal(bhoResolved.experimental, true);
  assert.match(bhoRules, /experimental regional\/classical language tier/);
  assert.match(bhoRules, /languageAccuracyNote/);

  const enResolved = resolveResponseLanguage({
    message: 'Tell me about inertia in English',
    selectedLanguage: 'bho',
    bridgeLanguage: 'bho',
  });
  const enRules = buildMentorLanguageInstructions(enResolved);
  assert.equal(enResolved.experimental, false);
  assert.doesNotMatch(enRules, /experimental regional\/classical language tier/);
});
