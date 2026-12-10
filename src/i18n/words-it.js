// All the it words (main file plus newer features' parts), loaded only when this language is used.
import base from './it.js';
import { withParts } from './merge.js';
export default withParts(base, import.meta.glob('./parts/*.it.js', { eager: true }));
