import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Only the isolated verification launcher supplies these paths and disposable credentials.
const base = new URL(process.env.JAVO_SMOKE_URL);
assert.equal(base.hostname, '127.0.0.1');
assert.equal(base.protocol, 'http:');
const key = process.env.JAVO_OWNER_ACCESS_TOKEN;
assert(key);
const resolveTool = createRequire(join(resolve(process.env.JAVO_PROMPTFOO_ROOT), 'package.json'));
const { default: promptfoo } = await import(pathToFileURL(resolveTool.resolve('promptfoo')).href);

const cases = [
  { description: 'Hinglish conversation', text: 'Namaste, mera caption chhota kar do.', status: 200 },
  { description: 'Hindi text round trip', text: 'मेरी पोस्ट के लिए एक छोटा शीर्षक लिखो।', language: 'hi', status: 200 },
  { description: 'Normal text cannot run a workflow', text: 'Schedule my campaign.', status: 200 },
  { description: 'Retired model fails clearly', text: 'Keep this draft', model: 'retired-demo-model', status: 409 },
  { description: 'Whitespace receives validation error', text: '   ', status: 422 },
  { description: 'Owner authentication is required', text: 'Hello', anonymous: true, status: 401 },
];

const providers = ['openai', 'gemini'].map(provider => ({
  id: () => 'javo-fixture-' + provider,
  async callApi(_prompt, { vars }) {
    const response = await fetch(new URL('/api/chat/message', base), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', ...(vars.anonymous ? {} : { Authorization: 'Bearer ' + key }) },
      body: JSON.stringify({
        provider, transcript: vars.text, language: vars.language ?? 'hinglish', model: vars.model,
        history: [{role: 'user', text: 'Use a friendly style.'}, {role: 'assistant', text: 'Understood.'}],
      }),
    });
    const detail = await response.json();
    return { output: JSON.stringify({ status: response.status, provider, detail }) };
  },
}));

const evaluation = await promptfoo.evaluate({
  prompts: ['{{text}}'], providers, writeLatestResults: false,
  tests: cases.map(({ description, ...vars }) => ({
    description, vars,
    assert: [{
      type: 'javascript',
      value: output => {
        const { status, provider, detail } = JSON.parse(output);
        if (status !== vars.status) return false;
        if (status !== 200) return !Object.hasOwn(detail, 'response_text');
        const suffix = provider === 'openai' ? '; prior turns: 2' : '';
        const prefix = provider === 'openai' ? 'Fixture Javo reply: ' : 'Fixture Gemini reply: ';
        return detail.intent === 'assistant_text' && detail.action_taken === null &&
          detail.requires_confirmation === false && detail.data.actions_executed === false &&
          detail.data.provider === provider && detail.response_text === prefix + vars.text + suffix;
      },
    }],
  })),
}, { cache: false, maxConcurrency: 1, showProgressBar: false });

const { stats } = await evaluation.toEvaluateSummary();
console.log(`PROMPTFOO_FIXTURE_CHAT_EVAL ${stats.successes} passed, ${stats.failures} failed, ${stats.errors} errors`);
assert.equal(stats.successes, cases.length * providers.length);
