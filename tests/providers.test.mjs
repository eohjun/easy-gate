import { readFileSync } from 'node:fs'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { initializeAIService } from '../src/ai/AIService'
import { DEFAULT_AI_SETTINGS, loadProviderModels, resolveGrok } from '../src/ai/types'
import { ProcessModal } from '../src/modals/ProcessModal'

const request = vi.hoisted(() => vi.fn())
vi.mock('obsidian', () => ({ requestUrl: request, Modal: class {}, Component: class {} }))
const messages = [{ role: 'user', content: 'note' }]
const keys = { gemini: 'test', openai: 'test', claude: 'test', glm: 'test', grok: 'test' }
const settings = { ...DEFAULT_AI_SETTINGS, apiKeys: keys }
const last = () => request.mock.calls.at(-1)[0]
const body = () => JSON.parse(last().body)
const reply = json => request.mockResolvedValueOnce({ json })
const chat = { choices: [{ message: { content: 'ok' } }] }
let service
beforeEach(() => {
    vi.useFakeTimers()
    request.mockReset()
    service = initializeAIService(settings)
})
afterEach(() => {
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
})
it('migrates only known provider defaults, preserving overrides', () => {
    const saved = { openai: 'gpt-5', gemini: 'gemini-2.5-flash', claude: 'claude-sonnet-4-5-20241022', grok: 'grok-4-1-fast', glm: 'glm-4.6' }
    const models = loadProviderModels(saved)
    expect(models).toEqual({ grok: 'grok-4.3', glm: 'glm-5.3-flashx', openai: 'gpt-6.1-terra', gemini: 'gemini-3.5-flash-lite', claude: 'claude-sonnet-5-5' })
    expect(loadProviderModels({ ...models, claude: 'mine' }).claude).toBe('mine')
    service.updateSettings({ ...settings, models, useCustomModel: true, customModel: 'mine' })
    expect(service.getModelForProvider('gemini')).toBe('mine')
    expect(service.getModelForProvider('openai')).toBe('gpt-6.1-terra')
    expect(request).not.toHaveBeenCalled()
})
it('uses the Gemini key header and visible parts only', async () => {
    reply({ candidates: [{ content: { parts: [{ thought: true, text: 'secret' }, { text: 'yes' }] } }] })
    expect((await service.generateText(messages)).content).toBe('yes')
    expect(last().url).toMatch(/gemini-3.5-flash-lite:generateContent$/)
    expect(last().headers['x-goog-api-key']).toBe('test')
    expect(body().generationConfig).toEqual({ maxOutputTokens: 4096 })
})
it('uses bounded chat completions and preserves legacy custom parameters', async () => {
    reply(chat)
    await service.generateTextWithProvider('openai', messages, { maxTokens: 500 })
    expect(body()).toMatchObject({ model: 'gpt-6.1-terra', max_completion_tokens: 500, reasoning_effort: 'none' })
    expect(body()).not.toHaveProperty('temperature')
    expect(body()).not.toHaveProperty('max_tokens')
    reply(chat)
    await service.generateTextWithProvider('openai', messages, { model: 'custom' })
    expect(body().max_tokens).toBe(4096)
})
it('rejects Claude thinking-only output and suppresses up-front thinking', async () => {
    reply({ content: [{ type: 'thinking' }] })
    expect((await service.generateTextWithProvider('claude', messages)).success).toBe(false)
    expect(body().thinking.type).toBe('between_tools')
    expect(body()).not.toHaveProperty('temperature')
})
it('matches Grok defaults, persisted reasoning and old Fast IDs on the wire', async () => {
    for (const [id, effort] of [[undefined, 'low'], ['', 'low'], ['grok-4-1-fast', 'low'], ['grok-4-1-fast-reasoning', 'low'], ['grok-4-1-fast-non-reasoning', 'none']]) {
        const models = loadProviderModels({ grok: id })
        const persisted = resolveGrok(id)
        expect(resolveGrok(models.grok, persisted.effort)).toEqual({ model: 'grok-4.3', effort })
        service.updateSettings({ ...settings, provider: 'grok', models, grokReasoningEffort: persisted.effort })
        reply(chat)
        await service.generateText(messages)
        expect(body()).toMatchObject({ model: 'grok-4.3', reasoning_effort: effort, max_completion_tokens: 4096 })
        expect(body()).not.toHaveProperty('max_tokens')
        expect(body()).not.toHaveProperty('temperature')
    }
    reply(chat)
    await service.generateTextWithProvider('grok', messages, { model: 'grok-4.7' })
    expect(body()).not.toHaveProperty('reasoning_effort')
    reply(chat)
    await service.generateTextWithProvider('grok', messages, { model: 'grok-4-1-fast-private' })
    expect(body().model).toBe('grok-4-1-fast-private')
})
it('enables reasoning for FlashX and never sends none to Sol', async () => {
    for (const id of [undefined, '', 'glm-4.6']) {
        const models = loadProviderModels({ glm: id })
        service.updateSettings({ ...settings, models })
        reply(chat)
        await service.generateTextWithProvider('glm', messages)
        expect(body()).toMatchObject({ model: 'glm-5.3-flashx', thinking: { type: 'enabled' }, temperature: 1 })
    }
    reply(chat)
    await service.generateTextWithProvider('openai', messages, { model: 'gpt-6.2-sol' })
    expect(body()).not.toHaveProperty('reasoning_effort')
})
it('allows explicit Grok and GLM selections and sends the original bearer token', async () => {
    for (const [id, model] of [['grok', 'grok-4.7'], ['glm','glm-4.7']]) {
        reply(chat)
        expect((await service.generateTextWithProvider(id, messages, { model })).success).toBe(true)
        expect(body().model).toBe(model)
        expect(last().headers.Authorization).toBe('Bearer test')
    }
})
it('checks Gemini and Claude keys without generating content', async () => {
    for (const id of ['gemini', 'claude']) {
        reply({ models: [], data: [] })
        expect((await service.testApiKey(id, 'test')).success).toBe(true)
        expect(last().method).toBe('GET')
        expect(last().body).toBeUndefined()
    }
})
it('accepts slow answers and suppresses duplicate billing until the transport settles', async () => {
    request.mockRejectedValueOnce(new Error('401'))
    expect((await service.generateText(messages)).errorCode).toBe('UNAUTHORIZED')
    let finish
    request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const slow = service.generateText(messages)
    await vi.advanceTimersByTimeAsync(16000)
    finish({ json: { candidates: [{ content: { parts: [{ text: 'slow' }] } }] } })
    expect((await slow).content).toBe('slow')
    request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = service.generateText(messages)
    await vi.advanceTimersByTimeAsync(180001)
    expect((await pending).errorCode).toBe('TIMEOUT')
    expect((await service.generateText(messages)).error).toContain('still pending')
    expect(request).toHaveBeenCalledTimes(3)
    finish({ json: {} })
    await vi.advanceTimersByTimeAsync(0)
    reply({ candidates: [{ content: { parts: [{ text: 'again' }] } }] })
    expect((await service.generateText(messages)).content).toBe('again')
    expect(request).toHaveBeenCalledTimes(4)
})
it('keeps provider failures out of the completed modal state', async () => {
    const modal = new ProcessModal({ app: {}, config: { provider: 'gemini', customPrompt: 'summary' }, clipData: { content: '$&' } })
    reply({ error: { message: 'denied' } })
    await modal.startProcessing()
    expect(modal.state).toBe('error')
    expect(modal.errorMessage).toBe('denied')
    expect(body().contents[0].parts[0].text).toContain('$&')
    reply({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] })
    await modal.startProcessing()
    expect(modal.state).toBe('completed')
})

it('loads and reopens the migrated selection in the production bundle without transport', async () => {
    const mod = {}
    const host = new Proxy({ requestUrl: request }, { get: (target, name) => target[name] ?? class {} })
    new Function('module', 'require', readFileSync('main.js', 'utf8'))(mod, () => host)
    const plugin = new mod.exports.default()
    let saved = { ai: { models: { grok: 'grok-4-1-fast-non-reasoning', glm: 'glm-4.6' }, apiKeys: keys } }
    plugin.loadData = async () => saved
    await plugin.loadSettings()
    saved = JSON.parse(JSON.stringify(plugin.settings))
    await plugin.loadSettings()
    expect(plugin.settings.ai).toMatchObject({
        grokReasoningEffort: 'none', models: { grok: 'grok-4.3', glm: 'glm-5.3-flashx' }, apiKeys: keys
    })
    expect(request).not.toHaveBeenCalled()
})
it('keeps an explicit GLM custom override distinct from the saved default', async () => {
    service.updateSettings({ ...settings, provider: 'glm', useCustomModel: true, customModel: 'glm-4.6' })
    reply(chat)
    await service.generateText(messages)
    expect(body().model).toBe('glm-4.6')
})
