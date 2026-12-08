/**
 * Showdown gen5 sprite URL for a species display name.
 *
 * The CDN keeps ONE hyphen between the base species and the forme id
 * (`calyrex-icerider`, `rotom-wash`, `indeedee-f`), which mirrors
 * `sprite_resolver::primary_slug` on the Rust side. `PokemonSprite` still owns
 * the fallback chain, so a miss degrades to HD/placeholder, never a broken
 * image.
 */
const MEGA_OVERRIDES: Record<string, string> = {
  barbaraclemega: "https://i.pokebase.app/main/TI4unauRtF7TP2a-8H_Wy.png",
  dragalgemega: "https://i.pokebase.app/main/RhuKCEYYtKtbzMBDSI7A1.png",
  eelektrossmega: "https://i.pokebase.app/main/5GHRGs9McUiX4BjoYqd38.png",
  falinksmega: "https://i.pokebase.app/main/HdKE8iHmf-J7uQ0RaXO5j.png",
  malamarmega: "https://i.pokebase.app/main/L9rgKcYfAR2j4nHf_1wwm.png",
  meowsticmega: "https://i.pokebase.app/main/7v6A9qAhbML5vyolx229v.png",
  pyroarmega: "https://i.pokebase.app/main/myJFOQyFJsZpOyZ_14Yf6.png",
  raichumegax: "https://i.pokebase.app/main/a20e-d4V73qef-lNZUpNy.png",
  raichumegay: "https://i.pokebase.app/main/wNBBtV4H9CQXdypC1dpoq.png",
  scolipedemega: "https://i.pokebase.app/main/C0TigXat2PT7aCBMoEoJC.png",
  scraftymega: "https://i.pokebase.app/main/1InVRTWUPUyXhq2qIn143.png",
  staraptormega: "https://i.pokebase.app/main/hr7vpPNCIpHcRTsgjaqeQ.png",
  tatsugirimega:
    "https://img.pokebase.app/pokemon-champions/RhbTK7jpoUlloLcUMJmqR-160x160.png",
};

export function showdownSpriteFor(species: string): string {
  const id = (part: string) => part.toLowerCase().replace(/[^a-z0-9]+/g, "");
  let canonical = id(species);
  // Showdown splits Tatsugiri's Mega by forme (Curly/Droopy/Stretchy-Mega);
  // they share one Champions artwork, as in sprite_resolver.rs.
  if (canonical.startsWith("tatsugiri") && canonical.endsWith("mega")) canonical = "tatsugirimega";
  const override = MEGA_OVERRIDES[canonical];
  if (override) return override;
  const [base, ...forme] = species.split("-");
  const slug = forme.length > 0 ? `${id(base)}-${id(forme.join(""))}` : id(base);
  return `https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`;
}
