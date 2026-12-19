import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { initializeAIService } from '../src/ai/AIService'
import { DEFAULT_AI_SETTINGS, loadProviderModels } from '../src/ai/types'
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
    expect(models).toEqual({ ...saved, openai: 'gpt-6.1-terra', gemini: 'gemini-3.5-flash-lite', claude: 'claude-sonnet-5-5' })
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
it('prevents unconfirmed model and price changes before transport', async () => {
    for (const [id, model] of [['grok', 'grok-4-1-fast'], ['grok', 'grok-4-1-fast-non-reasoning'], ['grok', ''], ['glm',''], ['gemini','gemini-2.5-pro']]) {
        expect((await service.generateTextWithProvider(id, messages, { model })).success).toBe(false)
    }
    expect((await service.generateTextWithProvider('openai', [{ role: 'user', content: '한'.repeat(90000) }])).success).toBe(false)
    expect(request).not.toHaveBeenCalled()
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
it('clears timers after failures and never retries a timeout', async () => {
    request.mockRejectedValueOnce(new Error('401'))
    expect((await service.generateText(messages)).errorCode).toBe('UNAUTHORIZED')
    request.mockImplementationOnce(() => new Promise(() => {}))
    const pending = service.generateText(messages)
    await vi.advanceTimersByTimeAsync(15001)
    expect((await pending).errorCode).toBe('TIMEOUT')
    expect(request).toHaveBeenCalledTimes(2)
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
