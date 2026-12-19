import { App, PluginSettingTab, Setting, Platform, Notice, TextComponent, ButtonComponent } from 'obsidian'
import OpenGatePlugin from './main'
import { ModalEditGate } from './ModalEditGate'
import { createEmptyGateOption } from './fns/createEmptyGateOption'
import { GateFrameOption } from './GateOptions'
import { resolveGrok, loadProviderModels, AI_PROVIDERS, AIProviderType, SavedPrompt } from './ai/types'
import { getAIService } from './ai'

export class SettingTab extends PluginSettingTab {
    plugin: OpenGatePlugin
    shouldNotify: boolean
    private editor?: HTMLElement

    constructor(app: App, plugin: OpenGatePlugin) {
        super(app, plugin)
        this.plugin = plugin
    }

    async updateGate(gate: GateFrameOption) {
        await this.plugin.addGate(gate)
        this.display()
    }

    hide(): void {
        this.editor?.remove()
        this.editor = undefined
        super.hide()
    }

    display(): void {
        this.editor = undefined
        this.shouldNotify = false
        const { containerEl } = this
        containerEl.empty()

        // Mobile Warning
        if (Platform.isMobileApp) {
            containerEl
                .createEl('div', {
                    text: 'On mobile, some websites may not work. It is a limitation of Obsidian Mobile. Please use Obsidian Desktop instead. Follow me on Twitter to get the latest updates: ',
                    cls: 'open-gate-mobile-warning'
                })
                .createEl('a', {
                    text: '@reallygood83',
                    cls: 'open-gate-mobile-link',
                    href: 'https://twitter.com/reallygood83'
                })
        }

        // ============================
        // Gates Section
        // ============================
        containerEl.createEl('h2', { text: '🌐 Gates' })

        containerEl.createEl('button', { text: 'New gate', cls: 'mod-cta' }).addEventListener('click', () => {
            new ModalEditGate(this.app, createEmptyGateOption(), this.updateGate.bind(this)).open()
        })

        containerEl.createEl('hr')

        const settingContainerEl = containerEl.createDiv('setting-container')

        for (const gateId in this.plugin.settings.gates) {
            const gate = this.plugin.settings.gates[gateId]
            const gateEl = settingContainerEl.createEl('div', {
                attr: {
                    'data-gate-id': gate.id,
                    class: 'open-gate--setting--gate'
                }
            })

            new Setting(gateEl)
                .setName(gate.title)
                .setDesc(gate.url)
                .addButton((button) => {
                    button.setButtonText('Delete').onClick(async () => {
                        await this.plugin.removeGate(gateId)
                        gateEl.remove()
                    })
                })
                .addButton((button) => {
                    button.setButtonText('Edit').onClick(() => {
                        new ModalEditGate(this.app, gate, this.updateGate.bind(this)).open()
                    })
                })
        }

        // ============================
        // AI Settings Section (v2.0)
        // ============================
        if (!Platform.isMobileApp) {
            this.displayAISettings(containerEl)
        }

        // ============================
        // Help Section
        // ============================
        containerEl.createEl('h2', { text: '❓ Help' })

        containerEl.createEl('small', {
            attr: {
                style: 'display: block; margin-bottom: 5px'
            },
            text: 'When you delete or edit a gate, you need to reload Obsidian to see the changes.'
        })

        containerEl.createEl('small', {
            attr: {
                style: 'display: block; margin-bottom: 1em;'
            },
            text: `To reload Obsidian, you can use the menu "view -> Force reload" or "Reload App" in the command palette.`
        })

        new Setting(containerEl)
            .setName('Follow me on Twitter')
            .setDesc('@reallygood83')
            .addButton((button) => {
                button.setCta()
                button.setButtonText('YouTube').onClick(() => {
                    window.open('https://www.youtube.com/@%EB%B0%B0%EC%9B%80%EC%9D%98%EB%8B%AC%EC%9D%B8-p5v')
                })
            })
            .addButton((button) => {
                button.setCta()
                button.setButtonText('Twitter').onClick(() => {
                    window.open('https://twitter.com/reallygood83')
                })
            })
    }

    /**
     * AI 설정 섹션 렌더링
     */
    private displayAISettings(containerEl: HTMLElement): void {
        containerEl.createEl('h2', { text: '🤖 AI Settings' })

        // API 키 관리 섹션
        this.displayAPIKeySection(containerEl)

        // 기본 Provider 선택
        this.displayDefaultProviderSection(containerEl)

        // 커스텀 모델 설정
        this.displayCustomModelSection(containerEl)

        // 클리핑 기본 설정
        this.displayClippingSettings(containerEl)

        // AI 생성 설정
        this.displayAIGenerationSettings(containerEl)

        // 저장된 프롬프트 관리
        this.displaySavedPromptsSection(containerEl)
    }

    /**
     * API 키 관리 테이블
     */
    private displayAPIKeySection(containerEl: HTMLElement): void {
        containerEl.createEl('h3', { text: '🔑 AI API 키 관리' })

        // 안내 메시지
        const infoEl = containerEl.createEl('div', { cls: 'setting-item-description' })
        infoEl.style.cssText = 'margin-bottom: 16px; padding: 12px; background: var(--background-secondary); border-radius: 8px;'

        const infoTitle = infoEl.createEl('p', { cls: 'setting-item-description' })
        infoTitle.style.cssText = 'margin: 0 0 8px 0;'
        infoTitle.createEl('strong', { text: '📌 사용 방법:' })

        const infoList = infoEl.createEl('ol')
        infoList.style.cssText = 'margin: 0; padding-left: 20px;'
        infoList.createEl('li', { text: '사용할 AI Provider의 API 키를 입력하세요' })
        const li2 = infoList.createEl('li')
        li2.createEl('strong', { text: '저장' })
        li2.appendText(' 버튼을 눌러 API 키를 저장하세요')
        const li3 = infoList.createEl('li')
        li3.createEl('strong', { text: '테스트' })
        li3.appendText(' 버튼으로 연결을 확인하세요')
        infoList.createEl('li', { text: '아래 "기본 AI Provider"에서 사용할 Provider를 선택하세요' })

        const providerIds = Object.keys(AI_PROVIDERS) as AIProviderType[]

        for (const providerId of providerIds) {
            const providerConfig = AI_PROVIDERS[providerId]
            const savedApiKey = this.plugin.settings.ai.apiKeys[providerId]
            const hasApiKey = savedApiKey && savedApiKey.trim().length > 0
            const currentModel = this.plugin.settings.ai.models[providerId]

            // 상태 표시
            const statusIcon = hasApiKey ? '🟢' : '⚪'
            const statusText = hasApiKey ? '키 저장됨' : '미설정'
            const hint = providerId === 'grok' && currentModel === 'grok-4.3'
                ? `추론 ${this.plugin.settings.ai.grokReasoningEffort || 'low'} · 100만 토큰당 입력 $1.25 / 출력 $2.50`
                : providerId === 'glm' && currentModel === 'glm-5.3-flashx'
                    ? '추론 필수 · 100만 토큰당 입력 ¥2 / 출력 ¥7 · Coding Plan 미지원'
                    : ''

            const settingEl = new Setting(containerEl).setName(`${statusIcon} ${providerConfig.displayName}`).setDesc(`상태: ${statusText} | 모델: ${currentModel || '선택 필요'} ${hint}`)

            // 임시 API 키 저장용
            let tempApiKey = ''

            // API 키 입력
            settingEl.addText((text) => {
                text.setPlaceholder('API 키 입력...')
                text.inputEl.type = 'password'
                text.inputEl.style.width = '200px'

                // 저장된 키가 있으면 마스킹 표시
                if (hasApiKey) {
                    text.setPlaceholder('••••••••••••••••••••')
                }

                text.onChange((value) => {
                    tempApiKey = value.trim()
                })
            })

            // 저장 버튼
            settingEl.addButton((button) => {
                button.setButtonText('저장').onClick(async () => {
                    if (tempApiKey.length > 0) {
                        this.plugin.settings.ai.apiKeys[providerId] = tempApiKey
                        await this.plugin.saveSettings()
                        new Notice(`✅ ${providerConfig.displayName} API 키가 저장되었습니다.`)
                        this.display() // UI 새로고침
                    } else {
                        new Notice('⚠️ API 키를 입력해주세요.')
                    }
                })
            })

            // 테스트 버튼 (키가 있을 때만 활성화)
            settingEl.addButton((button) => {
                button
                    .setButtonText('테스트')
                    .setDisabled(!hasApiKey)
                    .onClick(async () => {
                        button.setButtonText('테스트 중...')
                        button.setDisabled(true)

                        const aiService = getAIService()
                        if (aiService) {
                            const apiKey = this.plugin.settings.ai.apiKeys[providerId] || ''
                            const result = await aiService.testApiKey(providerId, apiKey)

                            if (result.success) {
                                new Notice(`✅ ${providerConfig.displayName} 연결 성공!`)
                            } else {
                                new Notice(`❌ ${providerConfig.displayName} 연결 실패: ${result.error}`)
                            }
                        }

                        button.setButtonText('테스트')
                        button.setDisabled(!hasApiKey)
                    })
            })

            // 모델 변경 버튼
            settingEl.addExtraButton((button) => {
                button
                    .setIcon('pencil')
                    .setTooltip('모델 변경')
                    .onClick(() => {
                        this.showEditor(settingEl.settingEl, `${providerConfig.displayName} 모델명`, { name: currentModel }, (id) => {
                            const ai = this.plugin.settings.ai
                            if (!id || ai.models[providerId] !== currentModel) return false
                            if (providerId === 'grok') {
                                ai.grokReasoningEffort = resolveGrok(id, id === currentModel ? ai.grokReasoningEffort : undefined).effort
                            }
                            ai.models[providerId] = loadProviderModels({ [providerId]: id })[providerId]
                            return true
                        })
                    })
            })

            if (providerId === 'grok' && currentModel === 'grok-4.3') {
                settingEl.addDropdown(dropdown => dropdown.addOptions({ low: 'low', none: 'none' })
                    .setValue(this.plugin.settings.ai.grokReasoningEffort || 'low')
                    .onChange(async value => {
                        this.plugin.settings.ai.grokReasoningEffort = value === 'none' ? 'none' : 'low'
                        await this.plugin.saveSettings()
                        this.display()
                    }))
            }

            // 삭제 버튼 (키가 있을 때만)
            if (hasApiKey) {
                settingEl.addExtraButton((button) => {
                    button
                        .setIcon('trash')
                        .setTooltip('API 키 삭제')
                        .onClick(() => {
                            this.showEditor(settingEl.settingEl, `${providerConfig.displayName} API 키를 삭제하시겠습니까?`, null, () => {
                                const keys = this.plugin.settings.ai.apiKeys
                                if (keys[providerId] !== savedApiKey) return false
                                delete keys[providerId]
                                return true
                            })
                        })
                })
            }
        }
    }

    /**
     * 기본 Provider 선택
     */
    private displayDefaultProviderSection(containerEl: HTMLElement): void {
        containerEl.createEl('h3', { text: '🎯 기본 AI Provider 선택' })

        const configuredProviders = (Object.keys(AI_PROVIDERS) as AIProviderType[]).filter(
            (id) => this.plugin.settings.ai.apiKeys[id] && this.plugin.settings.ai.apiKeys[id]!.trim().length > 0
        )

        // 설정된 Provider 목록 표시
        if (configuredProviders.length > 0) {
            const statusEl = containerEl.createEl('div', { cls: 'setting-item-description' })
            statusEl.style.cssText = 'margin-bottom: 12px; padding: 8px 12px; background: var(--background-modifier-success); border-radius: 6px; color: var(--text-success);'
            statusEl.appendText('✅ ')
            statusEl.createEl('strong', { text: `${configuredProviders.length}개` })
            statusEl.appendText(`의 Provider가 설정되어 있습니다: ${configuredProviders.map((id) => AI_PROVIDERS[id].displayName).join(', ')}`)
        } else {
            const statusEl = containerEl.createEl('div', { cls: 'setting-item-description' })
            statusEl.style.cssText = 'margin-bottom: 12px; padding: 8px 12px; background: var(--background-modifier-error); border-radius: 6px; color: var(--text-error);'
            statusEl.appendText('⚠️ 위에서 API 키를 설정하고 ')
            statusEl.createEl('strong', { text: '저장' })
            statusEl.appendText(' 버튼을 눌러주세요.')
        }

        new Setting(containerEl)
            .setName('사용할 AI Provider')
            .setDesc(configuredProviders.length > 0 ? '아래에서 기본으로 사용할 Provider를 선택하세요.' : 'API 키가 설정된 Provider만 선택할 수 있습니다.')
            .addDropdown((dropdown) => {
                // 설정된 프로바이더만 옵션으로 추가
                if (configuredProviders.length === 0) {
                    dropdown.addOption('none', '먼저 API 키를 설정해주세요')
                    dropdown.setDisabled(true)
                } else {
                    for (const providerId of configuredProviders) {
                        const config = AI_PROVIDERS[providerId]
                        const model = getAIService()?.getModelForProvider(providerId) || this.plugin.settings.ai.models[providerId]
                        dropdown.addOption(providerId, `${config.displayName} (${model})`)
                    }

                    // 현재 선택된 Provider가 configuredProviders에 있으면 설정
                    if (configuredProviders.includes(this.plugin.settings.ai.provider)) {
                        dropdown.setValue(this.plugin.settings.ai.provider)
                    } else {
                        // 없으면 첫 번째 Provider로 자동 설정
                        this.plugin.settings.ai.provider = configuredProviders[0]
                        dropdown.setValue(configuredProviders[0])
                        this.plugin.saveSettings()
                    }

                    dropdown.onChange(async (value) => {
                        this.plugin.settings.ai.provider = value as AIProviderType
                        await this.plugin.saveSettings()
                        this.display()
                        new Notice(`✅ ${AI_PROVIDERS[value as AIProviderType].displayName}가 기본 Provider로 설정되었습니다.`)
                    })
                }
            })
    }

    /**
     * 커스텀 모델 설정
     */
    private displayCustomModelSection(containerEl: HTMLElement): void {
        containerEl.createEl('h3', { text: '⚙️ 커스텀 모델 설정 (선택사항)' })

        new Setting(containerEl)
            .setName('커스텀 모델명 사용')
            .setDesc('기본 Provider의 모델명을 직접 지정합니다.')
            .addToggle((toggle) => {
                toggle.setValue(this.plugin.settings.ai.useCustomModel)
                toggle.onChange(async (value) => {
                    this.plugin.settings.ai.useCustomModel = value
                    await this.plugin.saveSettings()
                    this.display()
                })
            })

        if (this.plugin.settings.ai.useCustomModel) {
            new Setting(containerEl)
                .setName('커스텀 모델명')
                .setDesc(`현재 Provider: ${AI_PROVIDERS[this.plugin.settings.ai.provider].displayName}`)
                .addText((text) => {
                    text.setPlaceholder('모델명 입력...')
                    text.setValue(this.plugin.settings.ai.customModel)
                    text.onChange(async (value) => {
                        this.plugin.settings.ai.customModel = value
                        await this.plugin.saveSettings()
                    })
                })
        }
    }

    /**
     * 클리핑 기본 설정
     */
    private displayClippingSettings(containerEl: HTMLElement): void {
        containerEl.createEl('h3', { text: '📋 클리핑 기본 설정' })

        new Setting(containerEl)
            .setName('기본 저장 폴더')
            .setDesc('클리핑 노트가 저장될 기본 폴더입니다.')
            .addText((text) => {
                text.setPlaceholder('Clippings')
                text.setValue(this.plugin.settings.clipping.defaultFolder)
                text.onChange(async (value) => {
                    this.plugin.settings.clipping.defaultFolder = value || 'Clippings'
                    await this.plugin.saveSettings()
                })
            })

        new Setting(containerEl)
            .setName('파일명 형식')
            .setDesc('{title}, {date}, {time} 변수를 사용할 수 있습니다.')
            .addText((text) => {
                text.setPlaceholder('{title} - {date}')
                text.setValue(this.plugin.settings.clipping.filenameFormat)
                text.onChange(async (value) => {
                    this.plugin.settings.clipping.filenameFormat = value || '{title} - {date}'
                    await this.plugin.saveSettings()
                })
            })

        new Setting(containerEl)
            .setName('메타데이터 포함')
            .setDesc('클리핑 노트에 포함할 메타데이터를 선택합니다.')
            .addToggle((toggle) => {
                toggle.setTooltip('URL 포함')
                toggle.setValue(this.plugin.settings.clipping.includeUrl)
                toggle.onChange(async (value) => {
                    this.plugin.settings.clipping.includeUrl = value
                    await this.plugin.saveSettings()
                })
            })
            .addToggle((toggle) => {
                toggle.setTooltip('날짜 포함')
                toggle.setValue(this.plugin.settings.clipping.includeDate)
                toggle.onChange(async (value) => {
                    this.plugin.settings.clipping.includeDate = value
                    await this.plugin.saveSettings()
                })
            })
            .addToggle((toggle) => {
                toggle.setTooltip('작성자 포함')
                toggle.setValue(this.plugin.settings.clipping.includeAuthor)
                toggle.onChange(async (value) => {
                    this.plugin.settings.clipping.includeAuthor = value
                    await this.plugin.saveSettings()
                })
            })
    }

    /**
     * AI 생성 설정
     */
    private displayAIGenerationSettings(containerEl: HTMLElement): void {
        containerEl.createEl('h3', { text: '✨ AI 생성 설정' })

        new Setting(containerEl)
            .setName('기본 언어')
            .setDesc('AI가 응답할 때 사용할 기본 언어입니다.')
            .addDropdown((dropdown) => {
                dropdown.addOption('한국어', '한국어')
                dropdown.addOption('English', 'English')
                dropdown.addOption('日本語', '日本語')
                dropdown.addOption('中文', '中文')
                dropdown.setValue(this.plugin.settings.ai.defaultLanguage)
                dropdown.onChange(async (value) => {
                    this.plugin.settings.ai.defaultLanguage = value
                    await this.plugin.saveSettings()
                })
            })

        new Setting(containerEl)
            .setName('기본 템플릿')
            .setDesc('AI 처리 시 기본으로 사용할 템플릿입니다.')
            .addDropdown((dropdown) => {
                dropdown.addOption('basic-summary', '📝 기본 요약')
                dropdown.addOption('study-note', '📚 학습 노트')
                dropdown.addOption('analysis-report', '📊 분석 리포트')
                dropdown.addOption('idea-note', '💡 아이디어 노트')
                dropdown.setValue(this.plugin.settings.ai.defaultTemplate)
                dropdown.onChange(async (value) => {
                    this.plugin.settings.ai.defaultTemplate = value
                    await this.plugin.saveSettings()
                })
            })

        new Setting(containerEl)
            .setName('자동 태그 생성')
            .setDesc('AI가 콘텐츠를 분석하여 자동으로 태그를 생성합니다.')
            .addToggle((toggle) => {
                toggle.setValue(this.plugin.settings.ai.autoTags)
                toggle.onChange(async (value) => {
                    this.plugin.settings.ai.autoTags = value
                    await this.plugin.saveSettings()
                })
            })
    }

    /**
     * 저장된 프롬프트 관리
     */
    private displaySavedPromptsSection(containerEl: HTMLElement): void {
        containerEl.createEl('h3', { text: '💾 저장된 프롬프트' })

        const promptsContainer = containerEl.createDiv('saved-prompts-container')

        // 기존 프롬프트 목록
        for (let i = 0; i < this.plugin.settings.savedPrompts.length; i++) {
            const prompt = this.plugin.settings.savedPrompts[i]

            const row = new Setting(promptsContainer)
                .setName(`[${prompt.name}]`)
                .setDesc(prompt.prompt.substring(0, 50) + (prompt.prompt.length > 50 ? '...' : ''))
                .addButton((button) => {
                    button.setIcon('pencil').setTooltip('편집').onClick(() => this.editPrompt(row.settingEl, prompt))
                })
                .addButton((button) => {
                    button.setIcon('trash').setTooltip('삭제').onClick(() => {
                        this.showEditor(row.settingEl, `"${prompt.name}" 프롬프트를 삭제하시겠습니까?`, null, () => {
                            const prompts = this.plugin.settings.savedPrompts
                            if (prompts[i] !== prompt) return false
                            prompts.splice(i, 1)
                            return true
                        })
                    })
                })
        }

        const add = new Setting(promptsContainer).addButton((button) => {
            button.setButtonText('+ 새 프롬프트 추가').onClick(() => this.editPrompt(add.settingEl))
        })
    }

    private editPrompt(row: HTMLElement, original?: SavedPrompt): void {
        const fields = original ?? { name: '', prompt: '' }
        this.showEditor(row, original ? '프롬프트 이름' : '새 프롬프트 이름', fields, (name, prompt) => {
            const prompts = this.plugin.settings.savedPrompts
            if (original) {
                const index = prompts.indexOf(original)
                if (index < 0) return false
                prompts[index] = { ...original, name: name || original.name, prompt: prompt || original.prompt }
            } else {
                if (!name || !prompt) return false
                prompts.push({ id: `prompt-${Date.now()}`, name, prompt })
            }
            return true
        })
    }

    // Keep the controls and focus in the settings window, including detached tabs.
    private showEditor(
        row: HTMLElement,
        title: string,
        fields: { name: string; prompt?: string } | null,
        apply: (name: string, prompt: string) => boolean
    ): void {
        if (!row.isConnected || !this.containerEl.contains(row)) return
        this.editor?.remove()
        const panel = row.ownerDocument.createElement('div')
        panel.className = 'easy-gate-inline-editor'
        row.after(panel)
        this.editor = panel

        const label = panel.createEl(fields ? 'label' : 'div', { text: title })
        const name = fields ? label.createEl('input', { type: 'text', value: fields.name }) : null
        const body = fields?.prompt !== undefined ? panel.createEl('label', { text: '프롬프트 내용' }).createEl('textarea') : null
        if (body) body.value = fields?.prompt ?? ''
        const actions = panel.createDiv()
        const cancel = actions.createEl('button', { text: '취소', attr: { type: 'button' } })
        const submit = actions.createEl('button', { text: fields ? '저장' : '삭제', cls: fields ? 'mod-cta' : 'mod-warning', attr: { type: 'button' } })
        const active = () => this.editor === panel && panel.isConnected && this.containerEl.contains(panel)
        cancel.addEventListener('click', () => {
            if (!active()) return
            panel.remove()
            this.editor = undefined
        })
        submit.addEventListener('click', async () => {
            if (!active() || !apply(name?.value.trim() ?? '', body?.value.trim() ?? '')) return
            panel.remove()
            await this.plugin.saveSettings()
            if (this.editor === panel && row.isConnected && this.containerEl.contains(row)) this.display()
        })
        panel.addEventListener('keydown', (event) => {
            if (event.isComposing) return
            if (event.key === 'Escape' || (event.key === 'Enter' && event.target === name)) {
                event.preventDefault()
                event.stopPropagation()
                if (event.key === 'Escape') cancel.click()
                else if (body) body.focus()
                else submit.click()
            }
        })
        if (name) name.focus()
        else cancel.focus()
    }
}
