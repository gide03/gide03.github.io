// How much of the download has arrived, for the bar on the loading screen.
const files = new Map<string, { size: number; got: number }>();
let tell: (share: number) => void = () => {};
/** `show` gets the share that has arrived, from 0 to 1. */
export function onProgress(show: (share: number) => void) { tell = show; }

function report() {
  let size = 0, got = 0;
  for (const f of files.values()) { size += f.size; got += f.got; }
  tell(got / size);
}
/** Loads a file of about `kb` kilobytes and counts it. The size only sets how far the bar moves, so it need not be exact. */
export async function track<T>(name: string, kb: number, load: (arrived: (e: ProgressEvent) => void) => Promise<T>): Promise<T> {
  const file = { size: kb, got: 0 };
  files.set(name, file);
  const result = await load(e => { file.got = Math.max(file.got, Math.min(kb, e.loaded / 1024)); report(); });
  file.got = kb;
  report();
  return result;
}
