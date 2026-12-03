export const RADIUS = 26

/**
 * The clear glass card shared by the home-screen widgets, drawn to the
 * widget's size. Clear, not frosted: almost no tint, so the wallpaper stays
 * visible and sharp (Android widgets cannot blur what is behind them
 * anyway). A slight darkening keeps white text readable; the shape comes
 * from a bright rim (strong top-left, faint bottom-right), a lighter band
 * along the edges where real glass bends the light, a diagonal sheen, and a
 * soft glow of an accent colour at the top right. `divider` draws a hairline
 * under a header at that height.
 */
export function clearCardSvg(w: number, h: number, accent: string, divider?: number) {
  const r = RADIUS
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
<linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14162C" stop-opacity="0.24"/><stop offset="0.5" stop-color="#14162C" stop-opacity="0.10"/><stop offset="1" stop-color="#14162C" stop-opacity="0.20"/></linearGradient>
<radialGradient id="glow" cx="${w - 24}" cy="20" r="${w * 0.6}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${accent}" stop-opacity="0.30"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/><stop offset="0.3" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.95"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.3"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0.6"/></linearGradient>
<clipPath id="c"><rect x="0" y="0" width="${w}" height="${h}" rx="${r}"/></clipPath>
</defs>
<g clip-path="url(#c)">
<rect width="${w}" height="${h}" fill="url(#t)"/>
<rect width="${w}" height="${h}" fill="url(#glow)"/>
<rect width="${w}" height="${h}" fill="url(#sheen)"/>
<rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="${r - 3}" fill="none" stroke="#FFFFFF" stroke-opacity="0.10" stroke-width="6"/>
${divider ? `<line x1="${r}" y1="${divider}" x2="${w - r}" y2="${divider}" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1"/>` : ""}
</g>
<rect x="0.7" y="0.7" width="${w - 1.4}" height="${h - 1.4}" rx="${r}" fill="none" stroke="url(#rim)" stroke-width="1.4"/>
</svg>`
}
