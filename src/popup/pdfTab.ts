/** True when the URL's path ends in `.pdf` (case-insensitive), ignoring any
 *  query string or hash. Used to offer "Read this PDF" on PDF tabs. */
export function isPdfUrl(url: string): boolean {
  try {
    return /\.pdf$/i.test(new URL(url).pathname)
  } catch {
    return false
  }
}
