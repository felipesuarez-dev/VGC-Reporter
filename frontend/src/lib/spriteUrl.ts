/**
 * Showdown gen5 sprite URL for a species display name.
 *
 * The CDN keeps ONE hyphen between the base species and the forme id
 * (`calyrex-icerider`, `rotom-wash`, `indeedee-f`), which mirrors
 * `sprite_resolver::primary_slug` on the Rust side. `PokemonSprite` still owns
 * the fallback chain, so a miss degrades to HD/placeholder, never a broken
 * image.
 */
export function showdownSpriteFor(species: string): string {
  const id = (part: string) => part.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const [base, ...forme] = species.split("-");
  const slug = forme.length > 0 ? `${id(base)}-${id(forme.join(""))}` : id(base);
  return `https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`;
}
