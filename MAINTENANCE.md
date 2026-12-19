# AI requests and saved configuration

Model migration applies to the old per-provider defaults. Explicit custom
overrides and keys are preserved. No generation is triggered by loading
settings. The malformed Sonnet 4.5 date ID moves to Sonnet 5.5.
[GPT-5](https://developers.openai.com/api/docs/models/gpt-5)
($1.25/$10) retired. The suggested Sol replacement exceeds this rate.
Use [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)
($1/$5 standard). Inputs above 272K tokens cost more.

For [BigModel China](https://docs.bigmodel.cn/cn/guide/start/pricing),
new installations and stored glm-4.6 defaults use
[glm-5.3-flashx](https://docs.bigmodel.cn/cn/guide/models/vlm/glm-5.3-flash)
at ¥2/¥7 per million input/output tokens. Reasoning must stay enabled.
It can add latency and consume the output budget. The Coding Plan does
not currently cover FlashX. Other explicit IDs and custom settings remain.
The separate manual GLM key check uses the free glm-4.7-flash with Hello.
Gemini and Claude key tests list models. Key checks do not guarantee model access.

Generation waits up to 180 seconds. A 15-second deadline applies to GET
checks. When the UI times out, an identical POST to that URL stays blocked
in the provider until the original request settles. A timeout cannot
cancel server work. No automatic retries. Reloading the plugin clears
in-memory state, so check provider usage before resubmitting.

The analysis modal now exposes provider errors and refuses empty output.
Retry removes old result and action elements and spinner styles.

Bun 1.4.5 matches the repository workflow. Its text lock replaces the
old binary Bun and stale npm locks. CodeMirror view 6.43.13 matches
Obsidian 1.16.0's exact peer dependency. Electron provides build types only.
Verified using bun install --frozen-lockfile --ignore-scripts, bun run build,
bun run lint and bun run vitest run. Tests mock transport and the modal host.

## Provider evidence and limits

Checked 2026-12-19 against official documentation. Prices below are standard
USD per million text input/output tokens unless indicated. They do not
predict an invoice. Tokenization, actual output length, account terms and
future vendor prices can vary. No model discovery runs at startup.

- [Google retirement schedule](https://ai.google.dev/gemini-api/docs/deprecations)
  redirects 2.5 Flash to [3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)
  ($0.30/$2.50). Use that stable ID directly, send x-goog-api-key and
  [omit deprecated sampling options](https://aistudio.google.com/docs/whats-new-gemini-3.6).
- [Claude IDs](https://platform.claude.com/docs/en/about-claude/models/overview)
  and [pricing](https://platform.claude.com/docs/en/about-claude/pricing)
  put Sonnet 5.5 at $2/$10 vs $3/$15 for Sonnet 4 and 4.5.
  Its newer tokenizer can produce more tokens. Use [low effort and between_tools](https://platform.claude.com/docs/en/build-with-claude/effort)
  for text without up-front thinking. Only visible output is used.
- [OpenAI migration dates](https://developers.openai.com/api/docs/deprecations),
  [rates](https://developers.openai.com/api/docs/pricing) and
  [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create).
  Use max_completion_tokens. Only Luna and Terra request reasoning_effort
  none. Long inputs can incur a higher unit price.
- [Grok Fast retirement](https://docs.grok.com/developers/migration/may-15-retirement)
  already redirects Fast variants at [4.3 prices](https://docs.grok.com/developers/models/grok-4.3)
  ($1.25/$2.50). New Grok selections and Fast use low effort. The explicit
  non-reasoning variant retains none across saves. Grok 4.7 and custom IDs
  stay selectable. Chat requests use max_completion_tokens.

## Build verification

2026-12-19, Node 22.22.3. Public npm registry metadata and packages only.
Direct versions are pinned. TypeScript 6.0.3 matches typescript-eslint 8.76.0
(peer range below 6.1), with bundler resolution and explicit Node 22 types.
The existing noImplicitAny and strictNullChecks checks remain enabled.
The build targets CommonJS ES2018 with Obsidian and Electron external.
No live host, credentials, external service, installation or release was tested.

The initial hook rejected a test outside the TypeScript project. Include
tests in the project. normalizeGateOption accepts Partial<GateFrameOption>,
so the missing URL case needs no expected type error. Its runtime assertion
is unchanged. Rechecked ESLint on src and tests plus a no-emit type check.

## BRAT patch 2.0.12

2026-12-19. Synchronized the manifest, package and minimum app mapping.
Reinstalled the checkout from the lock with lifecycle scripts disabled.
Verified direct pins, type checking, lint, production build and offline
regressions. Root main.js matches the reviewed bundle byte for byte.
Checked the non-empty stylesheet and manifest and loaded settings with
a synthetic Obsidian host. GitHub publication is a separate step.
Bun records dependency pins but no root version. Frozen install passed.

The tag workflow checks the tag with or without a leading v, rebuilds
without the tracked bundle present and compares bytes before publishing.
Local negative controls rejected an incorrect tag and a stale bundle.
Only one publisher should upload assets for the tag.
