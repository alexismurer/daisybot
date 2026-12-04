// tests/agent/tools/generateImage.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockConfig = vi.hoisted(() => ({ POLLINATIONS_API_KEY: undefined as string | undefined }));

vi.mock('../../../src/config', () => ({ config: mockConfig }));

import { fetchImageBuffer } from '../../../src/agent/tools/generateImage';

function makeFetch({ ok = true, status = 200, contentType = 'image/png' } = {}) {
  return vi.fn().mockResolvedValue({
    ok,
    status,
    headers: { get: (_h: string) => contentType },
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockConfig.POLLINATIONS_API_KEY = undefined;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', makeFetch());
});

describe('fetchImageBuffer', () => {
  it('returns a Buffer on success', async () => {
    const result = await fetchImageBuffer('a cat', 1024, 1024);
    expect(result).toBeInstanceOf(Buffer);
    expect((result as Buffer).length).toBe(8);
  });

  it('builds URL with model=flux, nologo=true, width and height', async () => {
    const fetchMock = makeFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchImageBuffer('a dog', 512, 256);

    const [url] = fetchMock.mock.calls[0];
    expect(url).toContain('model=flux');
    expect(url).toContain('nologo=true');
    expect(url).toContain('width=512');
    expect(url).toContain('height=256');
  });

  it('omits safe=false by default', async () => {
    const fetchMock = makeFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchImageBuffer('a dog', 512, 512);

    expect(fetchMock.mock.calls[0][0]).not.toContain('safe=false');
  });

  it('adds safe=false when nsfw is true', async () => {
    const fetchMock = makeFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchImageBuffer('a dog', 512, 512, true);

    expect(fetchMock.mock.calls[0][0]).toContain('safe=false');
  });

  it('truncates prompt to 500 chars in URL', async () => {
    const fetchMock = makeFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchImageBuffer('a'.repeat(600), 1024, 1024);

    const [url] = fetchMock.mock.calls[0];
    const promptPart = url.split('/image/')[1].split('?')[0];
    expect(decodeURIComponent(promptPart).length).toBe(500);
  });

  it('sends Authorization header when POLLINATIONS_API_KEY is set', async () => {
    mockConfig.POLLINATIONS_API_KEY = 'secret';
    const fetchMock = makeFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchImageBuffer('a cat', 1024, 1024);

    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer secret' });
  });

  it('sends no Authorization header when POLLINATIONS_API_KEY is unset', async () => {
    const fetchMock = makeFetch();
    vi.stubGlobal('fetch', fetchMock);

    await fetchImageBuffer('a cat', 1024, 1024);

    expect(fetchMock.mock.calls[0][1].headers).toEqual({});
  });

  it("returns 'rate_limited' on HTTP 402", async () => {
    vi.stubGlobal('fetch', makeFetch({ ok: false, status: 402 }));
    expect(await fetchImageBuffer('a cat', 1024, 1024)).toBe('rate_limited');
  });

  it('returns null when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    expect(await fetchImageBuffer('a cat', 1024, 1024)).toBeNull();
  });

  it('returns null when response.ok is false', async () => {
    vi.stubGlobal('fetch', makeFetch({ ok: false, status: 500 }));
    expect(await fetchImageBuffer('a cat', 1024, 1024)).toBeNull();
  });

  it('returns null when content-type is not image', async () => {
    vi.stubGlobal('fetch', makeFetch({ contentType: 'text/html' }));
    expect(await fetchImageBuffer('a cat', 1024, 1024)).toBeNull();
  });
});
