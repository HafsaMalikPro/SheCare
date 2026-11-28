import Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../../config/configuration';
import { Errors } from '../../common/errors';

export interface AIMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface AICompletion {
  text: string;
  refused: boolean;
  provider: string;
  model: string;
}

/** Provider abstraction (FR-AI-05, NFR-PORT-01). */
export interface AIProvider {
  readonly name: string;
  readonly configured: boolean;
  complete(system: string, messages: AIMessageInput[]): Promise<AICompletion>;
}

/**
 * Claude via the official Anthropic SDK. Requests carry only the minimised context the service builds; the
 * provider is listed as a subprocessor and used only with the user's AI consent. Server-side refusal fallbacks
 * are enabled so a safety-classifier decline is retried on an appropriate model; a final refusal is surfaced.
 */
@Injectable()
export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';
  private readonly logger = new Logger(AnthropicProvider.name);
  private readonly client: Anthropic | null;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.client = env.AI_PROVIDER === 'anthropic' && env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 }) : null;
  }

  get configured() {
    return this.client !== null;
  }

  async complete(system: string, messages: AIMessageInput[]): Promise<AICompletion> {
    if (!this.client) throw Errors.unavailable('AI_NOT_CONFIGURED', 'The education assistant is not available.');
    try {
      const response = await this.client.beta.messages.create({
        model: this.env.AI_MODEL,
        max_tokens: 2000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system,
        messages,
      });
      if (response.stop_reason === 'refusal') return { text: '', refused: true, provider: this.name, model: response.model };
      const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
      return { text, refused: false, provider: this.name, model: response.model };
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw Errors.tooMany('The assistant is busy. Please try again in a minute.');
      if (e instanceof Anthropic.APIError) {
        this.logger.error(`AI provider error ${e.status ?? ''}`);
        throw Errors.unavailable('AI_UNAVAILABLE', 'The assistant is unavailable right now. Please try again later.');
      }
      throw e;
    }
  }
}
