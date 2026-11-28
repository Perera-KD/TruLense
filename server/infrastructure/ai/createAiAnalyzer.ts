import {
  type AIAnalyzer,
  DEFAULT_AI_MAX_INPUT_CHARS,
  DEFAULT_AI_MAX_OUTPUT_TOKENS,
} from '../../domain/aiAnalyzer.ts';
import {
  BedrockAiAnalyzer,
  DEFAULT_BEDROCK_MODEL_ID,
  DEFAULT_BEDROCK_REGION,
} from './bedrockAiAnalyzer.ts';
import { MockAiAnalyzer } from './mockAiAnalyzer.ts';

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Dependency-injection factory for AIAnalyzer.
 * Amazon Bedrock is strictly disabled unless BOTH `ENABLE_BEDROCK=true` AND `AI_PROVIDER=bedrock`
 * are explicitly configured.
 */
export function createAiAnalyzerFromEnv(env: NodeJS.ProcessEnv = process.env): AIAnalyzer {
  const maxInputChars = parsePositiveInt(env.AI_MAX_INPUT_CHARS, DEFAULT_AI_MAX_INPUT_CHARS);
  const maxOutputTokens = parsePositiveInt(
    env.AI_MAX_OUTPUT_TOKENS,
    DEFAULT_AI_MAX_OUTPUT_TOKENS,
  );
  const enableBedrock = env.ENABLE_BEDROCK?.trim().toLowerCase() === 'true';
  const aiProvider = env.AI_PROVIDER?.trim().toLowerCase() ?? 'mock';

  if (enableBedrock && aiProvider === 'bedrock') {
    return new BedrockAiAnalyzer({
      modelId: env.BEDROCK_MODEL_ID?.trim() || DEFAULT_BEDROCK_MODEL_ID,
      region: env.BEDROCK_REGION?.trim() || env.AWS_REGION?.trim() || DEFAULT_BEDROCK_REGION,
      maxInputChars,
      maxOutputTokens,
    });
  }

  return new MockAiAnalyzer({ maxInputChars });
}
