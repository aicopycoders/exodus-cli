/** Only media bytes, never Exodus headers, redirects, or server error pages. */
export async function mediaBytes(link: string, limit: number) {
  const url = new URL(link);
  if (url.protocol !== "https:" || url.username || url.password) throw Error();
  const response = await fetch(url, { redirect: "error", credentials: "omit", signal: AbortSignal.timeout(60000) });
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) throw Error();
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const data = await reader.read();
    if (data.done) break;
    size += data.value.length;
    if (size > limit) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(data.value);
  }
  const { checkDownloadSize } = await import("../commands/video-job-deps.js");
  checkDownloadSize(size, response.headers);
  return Buffer.concat(chunks);
}
