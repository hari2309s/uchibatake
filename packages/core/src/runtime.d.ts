/*
 * The only web standards core may name. The rest of the browser (window, document,
 * localStorage, fetch, IndexedDB) and Node are deliberately not available here.
 * - URL: to tidy an address (every runtime the app uses has it: browsers, the service worker, Node).
 * - Blob: only as the type of a photo's bytes.
 */
declare class URL {
  constructor(url: string, base?: string);
  readonly protocol: string;
  readonly host: string;
  readonly pathname: string;
  readonly origin: string;
}
interface Blob {
  readonly size: number;
  readonly type: string;
}
