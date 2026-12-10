// All the pt words (main file plus newer features' parts), loaded only when this language is used.
import base from './pt.js';
import { withParts } from './merge.js';
export default withParts(base, import.meta.glob('./parts/*.pt.js', { eager: true }));
