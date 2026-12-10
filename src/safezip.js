// Unpacking zip-based files (.pubwork, Word, Excel, OpenDocument) with a ceiling: a small file that would unpack to
// gigabytes (a "zip bomb") is refused before it can freeze or crash the tab. Real files are far below the limit.
import { unzipSync } from 'fflate';

export const UNZIP_LIMIT = 200 * 1024 * 1024; // 200 MB unpacked (real files are a few MB; phones cope with this)
export function unzipLimited(u8, { filter = () => true, limit = UNZIP_LIMIT } = {}) {
  let total = 0;
  return unzipSync(u8, {
    filter: (f) => {
      if (!filter(f)) return false;
      total += f.originalSize;
      if (total > limit) throw Object.assign(new Error('This file unpacks to more than Pubwork can hold'), { code: 'toobig' });
      return true;
    },
  });
}
