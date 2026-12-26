import { stubGlobal, unstubAllGlobals } from '../../../../support/globals';
import { getElevation } from '@/features/tours/data/services/swisstopo-elevation-service';

/** A fetch that only settles when its signal aborts — a Swisstopo that never answers. */
function hangingFetch() {
  jest.mocked(fetch).mockImplementationOnce(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      }),
  );
}

describe('getElevation', () => {
  beforeEach(() => {
    stubGlobal('fetch', jest.fn());
  });

  afterEach(() => {
    unstubAllGlobals();
    jest.useRealTimers();
  });

  it('should return elevation rounded to nearest meter on success', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ height: 2376.7 }), { status: 200 }));

    const result = await getElevation({ lng: 8.0, lat: 46.5 });
    expect(result).toBe(2377);
  });

  it('should round down when fractional part is below 0.5', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ height: 2376.3 }), { status: 200 }));

    const result = await getElevation({ lng: 8.0, lat: 46.5 });
    expect(result).toBe(2376);
  });

  it('should return elevation when height is a numeric string', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ height: '1850.0' }), { status: 200 }));

    const result = await getElevation({ lng: 7.5, lat: 46.8 });
    expect(result).toBe(1850);
  });

  it('should return null when height is "None" (outside Switzerland)', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ height: 'None' }), { status: 200 }));

    const result = await getElevation({ lng: 2.3, lat: 48.8 });
    expect(result).toBeNull();
  });

  it('should return null on non-OK HTTP response', async () => {
    jest.mocked(fetch).mockResolvedValueOnce(new Response('Server Error', { status: 500 }));

    const result = await getElevation({ lng: 8.0, lat: 46.5 });
    expect(result).toBeNull();
  });

  it('should return null on network error', async () => {
    jest.mocked(fetch).mockRejectedValueOnce(new Error('Network failure'));

    const result = await getElevation({ lng: 8.0, lat: 46.5 });
    expect(result).toBeNull();
  });

  it('should return null on timeout (AbortError)', async () => {
    jest
      .mocked(fetch)
      .mockRejectedValueOnce(Object.assign(new DOMException('Aborted', 'AbortError')));

    const result = await getElevation({ lng: 8.0, lat: 46.5 });
    expect(result).toBeNull();
  });

  it('should call the API with sr=2056 (LV95)', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ height: 500 }), { status: 200 }));

    await getElevation({ lng: 8.5402, lat: 47.3777 });

    expect(fetch).toHaveBeenCalledTimes(1);
    const url = jest.mocked(fetch).mock.calls[0]![0] as string;
    expect(url).toContain('sr=2056');
    expect(url).toContain('easting=');
    expect(url).toContain('northing=');
  });
  it('should abort the request and return null when the caller stops waiting', async () => {
    hangingFetch();
    const caller = new AbortController();
    const result = getElevation({ lng: 8.0, lat: 46.5 }, caller.signal);
    caller.abort();
    expect(await result).toBeNull();
  });

  it('should wait up to 10 seconds before giving up', async () => {
    jest.useFakeTimers();
    hangingFetch();
    let settled = false;
    const result = getElevation({ lng: 8.0, lat: 46.5 }).finally(() => (settled = true));
    await jest.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(await result).toBeNull();
  });

  // Review round 10 (Android): the app's own 10 s limit reached the log as an error, because
  // Android's fetch rejects an aborted request with a plain error, not an AbortError.
  it('should log its own timeout as one, whatever error the platform raises for the abort', async () => {
    jest.useFakeTimers();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.mocked(fetch).mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () =>
            reject(new Error('fetch failed: Fetch request has been canceled')),
          );
        }),
    );

    const result = getElevation({ lng: 8.0, lat: 46.5 });
    await jest.advanceTimersByTimeAsync(10_000);

    expect(await result).toBeNull();
    expect(warn).toHaveBeenCalledWith('[SwisstopoElevation]', 'Swisstopo elevation API timed out');
    expect(error).not.toHaveBeenCalled();
    warn.mockRestore();
    error.mockRestore();
  });
});
