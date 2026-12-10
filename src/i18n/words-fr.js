// All the fr words (main file plus newer features' parts), loaded only when this language is used.
import base from './fr.js';
import { withParts } from './merge.js';
export default withParts(base, import.meta.glob('./parts/*.fr.js', { eager: true }));
