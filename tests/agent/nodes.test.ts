// tests/agent/nodes.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AIMessage } from '@langchain/core/messages';
import type { Message } from 'discord.js';

const { mockChatModelInvoke, mockFetchImageBuffer, mockHasImageIntent, mockExtractImagePrompt } =
  vi.hoisted(() => {
    return {
      mockChatModelInvoke: vi.fn(),
      mockFetchImageBuffer: vi.fn().mockResolvedValue(null),
      mockHasImageIntent: vi.fn().mockReturnValue(false),
      mockExtractImagePrompt: vi.fn().mockReturnValue('a cat'),
    };
  });

vi.mock('../../src/config', () => ({
  config: {
    DISCORD_TOKEN: 'tok',
    DISCORD_CLIENT_ID: 'cid',
    SUPABASE_URL: 'https://x.supabase.co',
    SUPABASE_ANON_KEY: 'key',
    MODEL_PROVIDER: 'google',
    MODEL_NAME: 'gemini-2.0-flash',
    GOOGLE_API_KEY: 'fake',
  },
  createChatModel: () => ({ invoke: mockChatModelInvoke }),
}));

vi.mock('../../src/memory/longTerm', () => ({
  loadHistory: vi.fn().mockResolvedValue([]),
  loadFacts: vi.fn().mockResolvedValue([]),
  saveMessages: vi.fn().mockResolvedValue(undefined),
  upsertFacts: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../src/memory/persona', () => ({
  loadPersona: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../src/agent/tools/generateImage', () => ({
  fetchImageBuffer: mockFetchImageBuffer,
}));

vi.mock('../../src/agent/utils/imageIntent', () => ({
  hasImageIntent: mockHasImageIntent,
  extractImagePrompt: mockExtractImagePrompt,
}));

const { callLLMNode } = await import('../../src/agent/nodes');

const mockDiscordMessage = { reply: vi.fn() } as unknown as Message;

function baseState(overrides = {}) {
  return {
    userId: 'u1',
    channelId: 'c1',
    userMessage: 'hello',
    history: [],
    userFacts: [],
    userPersona: null,
    response: '',
    discordMessage: undefined as Message | undefined,
    isNsfwChannel: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockHasImageIntent.mockReturnValue(false);
  mockExtractImagePrompt.mockReturnValue('a cat');
  mockFetchImageBuffer.mockResolvedValue(null);
});

describe('callLLMNode', () => {
  it('calls chatModel.invoke and returns response', async () => {
    mockChatModelInvoke.mockResolvedValue(new AIMessage('Hello!'));

    const result = await callLLMNode(baseState());

    expect(mockChatModelInvoke).toHaveBeenCalledOnce();
    expect(result.response).toBe('Hello!');
  });

  it('does NOT call fetchImageBuffer when isNsfwChannel is false', async () => {
    mockChatModelInvoke.mockResolvedValue(new AIMessage('Hi'));
    mockHasImageIntent.mockReturnValue(true);

    await callLLMNode(baseState({ isNsfwChannel: false, discordMessage: mockDiscordMessage }));

    expect(mockFetchImageBuffer).not.toHaveBeenCalled();
  });

  it('does NOT call fetchImageBuffer when hasImageIntent returns false', async () => {
    mockChatModelInvoke.mockResolvedValue(new AIMessage('Hi'));
    mockHasImageIntent.mockReturnValue(false);

    await callLLMNode(
      baseState({ isNsfwChannel: true, discordMessage: mockDiscordMessage, userMessage: 'hello' })
    );

    expect(mockFetchImageBuffer).not.toHaveBeenCalled();
  });

  it('calls fetchImageBuffer with generated prompt when isNsfwChannel=true and hasImageIntent=true', async () => {
    const buf = Buffer.from('img');
    mockChatModelInvoke
      .mockResolvedValueOnce(new AIMessage('Generating!'))
      .mockResolvedValueOnce(new AIMessage('a vivid pink rabbit'));
    mockHasImageIntent.mockReturnValue(true);
    mockFetchImageBuffer.mockResolvedValue(buf);

    const result = await callLLMNode(
      baseState({ isNsfwChannel: true, discordMessage: mockDiscordMessage, userMessage: 'draw me a pink rabbit' })
    );

    expect(mockFetchImageBuffer).toHaveBeenCalledWith('a vivid pink rabbit', 1024, 1024, true);
    expect(result.imageBuffer).toBe(buf);
    expect(result.response).not.toBe('Generating!');
  });

  it('returns a rate-limit reply and no image when fetchImageBuffer returns rate_limited', async () => {
    mockChatModelInvoke
      .mockResolvedValueOnce(new AIMessage('Generating!'))
      .mockResolvedValueOnce(new AIMessage('a vivid pink rabbit'))
      .mockResolvedValueOnce(new AIMessage('Sorry, try again in an hour'));
    mockHasImageIntent.mockReturnValue(true);
    mockFetchImageBuffer.mockResolvedValue('rate_limited');

    const result = await callLLMNode(
      baseState({ isNsfwChannel: true, discordMessage: mockDiscordMessage, userMessage: 'draw me a pink rabbit' })
    );

    expect(result.response).toBe('Sorry, try again in an hour');
    expect(result.imageBuffer).toBeUndefined();
  });

  it('still returns the text response with no image when fetchImageBuffer returns null', async () => {
    mockChatModelInvoke
      .mockResolvedValueOnce(new AIMessage('Generating!'))
      .mockResolvedValueOnce(new AIMessage('a vivid prompt'));
    mockHasImageIntent.mockReturnValue(true);
    mockFetchImageBuffer.mockResolvedValue(null);

    const result = await callLLMNode(
      baseState({ isNsfwChannel: true, discordMessage: mockDiscordMessage, userMessage: 'draw me something' })
    );

    expect(result.response).toBe('Generating!');
    expect(result.imageBuffer).toBeUndefined();
  });
});
