/**
 * Turns "fancy" Unicode letters pasted from WhatsApp / Facebook (𝗠𝗮𝗿𝘆, 𝑴𝒂𝒓𝒚, Ｍａｒｙ …)
 * into plain letters, so names can be searched and sorted. Turkish letters are kept.
 */
export function plainName(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}
