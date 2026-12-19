import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'

// Separate the settings document from the main window. Exercise registered
// click handlers in the shipped bundle, including clicks on detached controls.
class Element extends EventTarget {
    children = []
    style = {}
    constructor(tag, ownerDocument, props = {}) {
        super()
        Object.assign(this, { tag, ownerDocument }, props)
    }
    get isConnected() { return this === this.ownerDocument.root || !!this.parent?.isConnected }
    all() { return [this, ...this.children.flatMap(child => child.all())] }
    contains(el) { return this.all().includes(el) }
    empty() { this.children.forEach(el => { el.parent = null }); this.children = [] }
    remove() { if (!this.parent) return; this.parent.children = this.parent.children.filter(el => el !== this); this.parent = null }
    after(el) { el.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, el) }
    createEl(tag, props) {
        const el = new Element(tag, this.ownerDocument, props)
        el.parent = this
        this.children.push(el)
        return el
    }
    createDiv() { return this.createEl('div') }
    appendText() {}
    focus() { this.ownerDocument.focused = this }
    click() { this.dispatchEvent(new Event('click')) }
    button(text) { return this.all().find(el => el.tag === 'button' && el.text === text) }
}

class Setting {
    constructor(parent) { this.settingEl = parent.createDiv() }
    setName(name) { this.settingEl.name = name; return this }
    setDesc() { return this }
    addButton(setup) {
        const el = this.settingEl.createEl('button')
        setup({
            setIcon() { return this }, setCta() { return this }, setDisabled() { return this },
            setTooltip(text) { el.text = text; return this },
            setButtonText(text) { el.text = text; return this },
            onClick(fn) { el.addEventListener('click', fn); return this }
        })
        return this
    }
    addExtraButton(setup) { return this.addButton(setup) }
    addText() { return this }
    addToggle() { return this }
    addDropdown() { return this }
}

async function setup() {
    const doc = { createElement: tag => new Element(tag, doc) }
    const root = doc.root = doc.createElement('div')
    const main = vi.fn()
    const host = new Proxy({
        Setting, Platform: {}, requestUrl: main,
        PluginSettingTab: class { containerEl = root; hide() {} }
    }, { get: (target, name) => target[name] ?? class {} })
    const mod = {}
    new Function('module', 'require', 'prompt', 'confirm', 'window', readFileSync('main.js', 'utf8'))(
        mod, () => host, main, main, { prompt: main, confirm: main })
    const plugin = new mod.exports.default()
    const noop = () => {}
    plugin.app = { workspace: { on: noop } }
    plugin.addCommand = plugin.registerView = plugin.addRibbonIcon = plugin.registerObsidianProtocolHandler =
        plugin.registerEvent = plugin.registerMarkdownCodeBlockProcessor = noop
    plugin.loadData = async () => ({
        uuid: 'fixture', unknown: false,
        ai: { apiKeys: { gemini: 'dummy-a', grok: 'dummy-b' }, grokReasoningEffort: 'none', customModel: 'custom' },
        savedPrompts: [{ id: 'one', name: 'A', prompt: 'line\ntwo', extra: 0 }, { id: 'two', name: 'A', prompt: 'second' }]
    })
    const save = plugin.saveData = vi.fn(async () => {})
    let tab
    plugin.addSettingTab = value => { tab = value }
    await plugin.onload()
    tab.display()
    const row = name => root.all().find(el => el.name?.includes(name))
    const panel = () => root.all().find(el => el.className === 'easy-gate-inline-editor')
    const field = tag => panel().all().find(el => el.tag === tag)
    return { tab, root, main, row, panel, field, save, settings: plugin.settings }
}

it('keeps model and key actions in the popout and never displays a saved key', async () => {
    const { root, main, row, panel, field, save, settings } = await setup()
    const before = structuredClone(settings)
    row('Grok').button('모델 변경').click()
    expect(panel().ownerDocument).toBe(root.ownerDocument)
    expect(field('input').value).toBe('grok-4.3')
    field('input').value = '  '
    panel().button('저장').click()
    panel().button('취소').click()
    expect(save).not.toHaveBeenCalled()
    row('Grok').button('모델 변경').click()
    field('input').value = ' grok-4-1-fast-non-reasoning '
    const submit = panel().button('저장')
    submit.click()
    submit.click()
    await new Promise(resolve => setImmediate(resolve))
    expect(save).toHaveBeenCalledTimes(1)
    expect(settings).toEqual(before)
    row('Grok').button('API 키 삭제').click()
    expect(JSON.stringify(panel().all().map(el => [el.text, el.value]))).not.toContain('dummy-')
    panel().button('취소').click()
    expect(settings).toEqual(before)
    row('Grok').button('API 키 삭제').click()
    panel().button('삭제').click()
    delete before.ai.apiKeys.grok
    expect(settings).toEqual(before)
    expect(save).toHaveBeenCalledTimes(2)
    expect(main).not.toHaveBeenCalled()
})

it('commits both prompt fields together and preserves IDs, blank edit defaults and duplicate names', async () => {
    const { root, main, panel, field, save, settings } = await setup()
    const prompts = settings.savedPrompts
    root.button('+ 새 프롬프트 추가').click()
    field('textarea').value = 'draft'
    panel().button('저장').click()
    panel().button('취소').click()
    expect(prompts).toHaveLength(2)
    root.button('+ 새 프롬프트 추가').click()
    field('input').value = ' New '
    field('textarea').value = ' '
    panel().button('저장').click()
    expect(save).not.toHaveBeenCalled()
    field('textarea').value = ' first\nsecond '
    panel().button('저장').click()
    await new Promise(resolve => setImmediate(resolve))
    const added = prompts[2]
    expect(added).toEqual({ id: expect.stringMatching(/^prompt-\d+$/), name: 'New', prompt: 'first\nsecond' })
    root.button('편집').click()
    expect(field('textarea').value).toBe('line\ntwo')
    field('input').value = 'discard'
    panel().button('취소').click()
    expect(prompts[0].name).toBe('A')
    root.button('편집').click()
    field('input').value = ' '
    field('textarea').value = ' edited '
    panel().button('저장').click()
    await new Promise(resolve => setImmediate(resolve))
    expect(prompts[0]).toEqual({ id: 'one', name: 'A', prompt: 'edited', extra: 0 })
    root.button('삭제').click()
    panel().button('취소').click()
    root.button('삭제').click()
    const remove = panel().button('삭제')
    remove.click()
    remove.click()
    expect(prompts.map(p => p.id)).toEqual(['two', added.id])
    expect(save).toHaveBeenCalledTimes(3)
    expect(main).not.toHaveBeenCalled()
})

it('ignores stale approvals, cancellations and delayed saves across tab changes', async () => {
    const { tab, root, main, row, panel, field, save, settings } = await setup()
    row('Grok').button('API 키 삭제').click()
    const old = panel()
    tab.hide()
    expect(panel()).toBeUndefined()
    old.button('삭제').click()
    tab.display()
    root.button('삭제').click()
    const stale = panel()
    tab.display()
    row('Gemini').button('모델 변경').click()
    const current = panel()
    old.button('삭제').click()
    old.button('취소').click()
    stale.button('삭제').click()
    stale.button('취소').click()
    expect(panel()).toBe(current)
    expect(save).not.toHaveBeenCalled()
    const pending = Promise.withResolvers()
    save.mockReturnValueOnce(pending.promise)
    field('input').value = ' my-model '
    current.button('저장').click()
    expect(settings.ai.models.gemini).toBe('my-model')
    tab.display()
    root.button('편집').click()
    const next = panel()
    expect(next).toBeDefined()
    pending.resolve()
    await new Promise(resolve => setImmediate(resolve))
    expect(panel()).toBe(next)
    root.button('삭제').click()
    next.button('취소').click()
    next.button('저장').click()
    settings.savedPrompts.shift()
    panel().button('삭제').click()
    expect(settings.savedPrompts[0].id).toBe('two')
    row('Grok').button('API 키 삭제').click()
    settings.ai.apiKeys.grok = 'replacement'
    panel().button('삭제').click()
    expect(settings.ai.apiKeys.grok).toBe('replacement')
    expect(save).toHaveBeenCalledTimes(1)
    expect(main).not.toHaveBeenCalled()
})
