// words of newer features are kept in parts/<feature>.<lang>.js until they are folded into the main files
export function withParts(base, parts) {
  const words = { ...base };
  for (const mod of Object.values(parts)) for (const [k, v] of Object.entries(mod.default || {})) if (!(k in words)) words[k] = v;
  return words;
}
