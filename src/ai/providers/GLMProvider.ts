/**
 * GLMProvider - Zhipu AI GLM API Integration
 *
 * Zhipu AI GLM API를 통한 텍스트 생성을 구현합니다.
 * GLM은 OpenAI 호환 API 형식을 사용합니다.
 * https://open.bigmodel.cn/dev/api
 */

import { BaseProvider } from './BaseProvider'
import { AIProviderType, AIProviderResponse, AIMessage, AIRequestOptions } from '../types'

interface GLMMessage {
    role: 'system' | 'user' | 'assistant'
    content: string
}

interface GLMRequest {
    model: string
    messages: GLMMessage[]
    temperature?: number
    max_tokens?: number
    thinking?: { type: 'disabled' }
    stream?: boolean
}

interface GLMResponse {
    id: string
    created: number
    model: string
    choices: {
        index: number
        message: {
            role: string
            content: string
        }
        finish_reason: string
    }[]
    usage?: {
        prompt_tokens: number
        completion_tokens: number
        total_tokens: number
    }
    error?: {
        code: string
        message: string
    }
}

export class GLMProvider extends BaseProvider {
    readonly id: AIProviderType = 'glm'
    readonly name = 'Zhipu AI (GLM)'

    async testApiKey(apiKey: string): Promise<boolean> {
        try {
            const url = `${this.config.endpoint}/chat/completions`

            const response = await this.makeRequest<GLMResponse>(url, {
                url,
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: 'glm-4.7-flash',
                    messages: [{ role: 'user', content: 'Hello' }],
                    max_tokens: 10
                } as GLMRequest)
            })

            return !response.error && !!response.choices
        } catch (error) {
            console.error('GLM API key test failed:', error)
            return false
        }
    }

    /**
     * 텍스트 생성
     */
    async generateText(messages: AIMessage[], apiKey: string, options?: AIRequestOptions): Promise<AIProviderResponse> {
        const model = options?.model || this.config.defaultModel
        const url = `${this.config.endpoint}/chat/completions`
        if (!model.trim()) return { success: false, content: '', error: 'Review GLM pricing and enter a model in settings.' }

        const requestBody: GLMRequest = {
            model,
            messages: messages.map((msg) => ({
                role: msg.role,
                content: msg.content
            })),
            ...(model === 'glm-4.7' && { thinking: { type: 'disabled' } }),
            temperature: options?.temperature ?? 0.7,
            max_tokens: options?.maxTokens ?? 4096,
            stream: false
        }

        try {
            const response = await this.makeRequest<GLMResponse>(url, {
                url,
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(requestBody)
            })

            if (response.error) {
                return {
                    success: false,
                    content: '',
                    error: response.error.message,
                    errorCode: response.error.code
                }
            }

            if (!response.choices || response.choices.length === 0) {
                return {
                    success: false,
                    content: '',
                    error: 'No response generated'
                }
            }

            const generatedText = response.choices[0].message.content

            if (typeof generatedText !== 'string' || !generatedText.trim()) {
                return { success: false, content: '', error: 'No visible text generated' }
            }
            return {
                success: true,
                content: generatedText,
                tokensUsed: response.usage?.total_tokens
            }
        } catch (error) {
            return this.handleError(error)
        }
    }
}
