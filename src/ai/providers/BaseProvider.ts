/**
 * BaseProvider - Abstract base class for all AI providers
 *
 * 모든 AI 프로바이더의 공통 기능을 제공합니다.
 */

import { AIProvider, AIProviderType, AIProviderConfig, AIProviderResponse, AIMessage, AIRequestOptions, AI_PROVIDERS } from '../types'
import { requestUrl, RequestUrlParam } from 'obsidian'

export abstract class BaseProvider implements AIProvider {
    abstract readonly id: AIProviderType
    abstract readonly name: string

    get config(): AIProviderConfig {
        return AI_PROVIDERS[this.id]
    }

    // requestUrl cannot be cancelled. A UI timeout must not release a pending paid request.
    private readonly pending = new Set<string>()

    protected async makeRequest<T>(url: string, options: RequestUrlParam): Promise<T> {
        const generation = options.method === 'POST' && typeof options.body === 'string'
        const timeoutMs = generation ? 180000 : 15000
        const key = generation ? url + '\n' + options.body : undefined
        if (key && this.pending.has(key)) {
            throw new Error('An identical request is still pending. No duplicate was sent.')
        }
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
            const timeout = new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('Request timed out')), timeoutMs)
            })
            const transport = requestUrl(options)
            if (key) this.pending.add(key)
            const response = await Promise.race([
                transport.finally(() => { if (key) this.pending.delete(key) }),
                timeout
            ])
            return response.json as T
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(`API request failed: ${error.message}`)
            }
            throw error
        } finally {
            if (timer !== undefined) clearTimeout(timer)
        }
    }

    /**
     * 공통 에러 핸들링
     */
    protected handleError(error: unknown): AIProviderResponse {
        let errorMessage = 'Unknown error occurred'

        if (error instanceof Error) {
            errorMessage = error.message
        } else if (typeof error === 'string') {
            errorMessage = error
        }

        // 일반적인 API 에러 메시지 파싱
        if (errorMessage.includes('401') || errorMessage.includes('Unauthorized')) {
            return {
                success: false,
                content: '',
                error: 'Invalid API key. Please check your API key in settings.',
                errorCode: 'UNAUTHORIZED'
            }
        }

        if (errorMessage.includes('429') || errorMessage.includes('rate limit')) {
            return {
                success: false,
                content: '',
                error: 'Rate limit exceeded. Please wait a moment and try again.',
                errorCode: 'RATE_LIMIT'
            }
        }

        if (/timed out|timeout/i.test(errorMessage) || errorMessage.includes('ETIMEDOUT')) {
            return {
                success: false,
                content: '',
                error: 'Request timed out. Processing may continue and incur charges. Check before retrying.',
                errorCode: 'TIMEOUT'
            }
        }

        return {
            success: false,
            content: '',
            error: errorMessage,
            errorCode: 'UNKNOWN'
        }
    }

    /**
     * 토큰 수 추정 (간단한 추정)
     */
    protected estimateTokens(text: string): number {
        // 간단한 추정: 평균적으로 1 토큰 = 4 문자 (영어 기준)
        // 한국어는 더 많은 토큰을 사용하므로 1.5배 적용
        const hasKorean = /[ㄱ-ㅎ|ㅏ-ㅣ|가-힣]/.test(text)
        const multiplier = hasKorean ? 1.5 : 1
        return Math.ceil((text.length / 4) * multiplier)
    }

    /**
     * API 키 테스트 (서브클래스에서 구현)
     */
    abstract testApiKey(apiKey: string): Promise<boolean>

    /**
     * 텍스트 생성 (서브클래스에서 구현)
     */
    abstract generateText(messages: AIMessage[], apiKey: string, options?: AIRequestOptions): Promise<AIProviderResponse>
}
