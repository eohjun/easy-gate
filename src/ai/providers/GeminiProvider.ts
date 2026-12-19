/**
 * GeminiProvider - Google Gemini API Integration
 *
 * Google Gemini API를 통한 텍스트 생성을 구현합니다.
 * https://ai.google.dev/docs
 */

import { BaseProvider } from './BaseProvider'
import { AIProviderType, AIProviderResponse, AIMessage, AIRequestOptions } from '../types'

interface GeminiContent {
    parts: { text: string }[]
    role: 'user' | 'model'
}

interface GeminiRequest {
    contents: GeminiContent[]
    generationConfig?: {
        temperature?: number
        maxOutputTokens?: number
        topP?: number
        topK?: number
    }
    systemInstruction?: {
        parts: { text: string }[]
    }
}

interface GeminiResponse {
    candidates?: {
        content: {
            parts: { text?: string; thought?: boolean }[]
            role: string
        }
        finishReason: string
    }[]
    usageMetadata?: {
        promptTokenCount: number
        candidatesTokenCount: number
        totalTokenCount: number
    }
    error?: {
        code: number
        message: string
        status: string
    }
}

export class GeminiProvider extends BaseProvider {
    readonly id: AIProviderType = 'gemini'
    readonly name = 'Google Gemini'

    /**
     * API 키 유효성 테스트
     */
    async testApiKey(apiKey: string): Promise<boolean> {
        try {
            const url = `${this.config.endpoint}/models`
            const response = await this.makeRequest<{ models?: unknown[] }>(url, {
                url,
                method: 'GET',
                headers: { 'x-goog-api-key': apiKey }
            })
            return Array.isArray(response.models)
        } catch (error) {
            console.error('Gemini API key test failed:', error)
            return false
        }
    }

    /**
     * 텍스트 생성
     */
    async generateText(messages: AIMessage[], apiKey: string, options?: AIRequestOptions): Promise<AIProviderResponse> {
        const model = options?.model || this.config.defaultModel
        if (model.trim() === 'gemini-2.5-pro') {
            return { success: false, content: '', error: 'Gemini 2.5 Pro redirects at new rates. Review pricing and choose a current model.' }
        }
        const url = `${this.config.endpoint}/models/${encodeURIComponent(model)}:generateContent`

        // Gemini 형식으로 메시지 변환
        const { contents, systemInstruction } = this.convertMessages(messages)

        const requestBody: GeminiRequest = {
            contents,
            generationConfig: {
                ...(!/^gemini-[34]/.test(model) && { temperature: options?.temperature ?? 0.7, topP: 0.95, topK: 40 }),
                maxOutputTokens: options?.maxTokens ?? 4096
            }
        }

        // 시스템 프롬프트 추가
        if (systemInstruction) {
            requestBody.systemInstruction = {
                parts: [{ text: systemInstruction }]
            }
        }

        try {
            const response = await this.makeRequest<GeminiResponse>(url, {
                url,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey
                },
                body: JSON.stringify(requestBody)
            })

            if (response.error) {
                return {
                    success: false,
                    content: '',
                    error: response.error.message,
                    errorCode: response.error.status
                }
            }

            if (!response.candidates || response.candidates.length === 0) {
                return {
                    success: false,
                    content: '',
                    error: 'No response generated'
                }
            }

            const generatedText = response.candidates[0].content?.parts?.filter(part => !part.thought).map((part) => part.text).join('')

            if (typeof generatedText !== 'string' || !generatedText.trim()) {
                return { success: false, content: '', error: 'No visible text generated' }
            }
            return {
                success: true,
                content: generatedText,
                tokensUsed: response.usageMetadata?.totalTokenCount
            }
        } catch (error) {
            return this.handleError(error)
        }
    }

    /**
     * 메시지를 Gemini 형식으로 변환
     */
    private convertMessages(messages: AIMessage[]): {
        contents: GeminiContent[]
        systemInstruction: string | null
    } {
        const contents: GeminiContent[] = []
        let systemInstruction: string | null = null

        for (const msg of messages) {
            if (msg.role === 'system') {
                // Gemini는 시스템 프롬프트를 별도로 처리
                systemInstruction = msg.content
            } else {
                contents.push({
                    parts: [{ text: msg.content }],
                    role: msg.role === 'assistant' ? 'model' : 'user'
                })
            }
        }

        return { contents, systemInstruction }
    }
}
