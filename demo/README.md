# Interactive spellbook

Run `npm run build` and serve the repository root over localhost. Open `/demo/` to try the current build. `npx playwright test tests/demo.spec.ts` exercises the editor against that build without starting a server.

## Using the spellbook

- **Gallery** shows six still previews. Choosing one applies its text, circle style and colors.
- **Try loading** simulates a file upload with progress or an API request of unknown duration. It runs on a separate loader without sending data or changing the editor.
- **Share** copies a link with the spell settings in the URL fragment. Editing a spell also updates the address bar. Anyone with the link can read the spell text and customize their own copy.
- **Share → PNG or GIF** renders just the circle in the browser. PNG preserves full transparency at 512 × 512. The 320 × 320 GIF loops over 36 frames and uses one transparent color. Both exports and the gallery previews use WebGL 2.
- **Get code** generates a plain HTML snippet, a React component or a Vue 3 single-file component. Automatic preview sizing exports at 160 px. Set a specific size in Rendering settings to override it.

The build creates `demo/build/artwork.js` separately from the library. The gallery and image downloads load this module on demand. It bundles the project's WebGL renderer and the MIT-licensed `gifenc` encoder. Neither the encoder nor the demo assets are shipped in the npm package.

## Deployment

The [Pages workflow](../.github/workflows/deploy-demo.yml) publishes the HTML, assets and library on pushes to `main`. It adjusts the import because `dist/` sits beside `index.html` in the published site. The Cloudflare Worker serves the same files at [magic-loading.yeonseong.dev](https://magic-loading.yeonseong.dev/). Only changes to the Worker or its routes need a separate `npx wrangler deploy --config demo/wrangler.jsonc`.

## Design references

- [Patatap](https://www.awwwards.com/sites/patatap) inspired the immediate response to a tap or keystroke. The circle itself is the cast button.
- [Choo-Choo World](https://www.awwwards.com/sites/choo-choo-world) inspired editing the scene in place. The live circle stays in view as you adjust the controls.

The circle is rendered by the package. Scroll past the controls to tilt the same circle onto a stone terrace and trigger its completion burst. Scroll up to restore the edited angle, or tap the landed circle to cast again. Focus mode and reduced motion skip this scene. The outer dial, compass points and sparks belong to the demo. The typefaces are [Cormorant Garamond](assets/cormorant-garamond-OFL.txt) and [Manrope](assets/manrope-OFL.txt), both distributed under the SIL Open Font License.

### Background artwork

[The night sky](assets/night.webp) was generated with the built-in OpenAI image tool and encoded as WebP.

<details>
<summary>Generation prompt</summary>

Ultrawide 16:9 edge-to-edge atmospheric night landscape, a matte painting background plate for an exquisitely crafted fantasy interactive artwork, no UI. A HUGE, very dark indigo-black night sky occupying 85% of the image, fading through midnight ultramarine to a muted lavender glow at the low horizon. A river of ethereal violet nebula dust, finely detailed mist and stars crosses DIAGONALLY from the middle far left edge down toward the low middle horizon and curls back up a little at the far right. Very subtle painterly wisps of peripheral clouds with soft silver violet rims at the edges. Many tiny, elegant pinprick stars varying in brightness, scattered unevenly like a real night sky, only one or two tiny diagonal distant meteor trails. A narrow silhouette of sharp, receding alpine mountain ridges at the very bottom of the composition, mist in their valleys, ridges rise up along the left corner, tiniest dark pine silhouettes against the mist. A slender quiet mirror lake in the low gap between mountains at bottom center left with a distant cold lavender reflection. Ethereal atmospheric perspective. Lyrical Japanese art direction and meticulous painted fine brushwork, moody, cinematic, deep dark shadows. Very restrained monochromatic blue violet palette, most of the sky so dark it's nearly black. Reserve enormous calm open sky in the middle and upper areas for future overlays. No moon, no planets, no shapes or circles, no characters, no buildings, no lettering, no graphics, no signs. Wide panoramic cinematic landscape.

</details>

[The moonlit terrace](assets/terrace.webp) was generated with the built-in OpenAI image tool and encoded as WebP. The circle and pillar of light are rendered live over the empty background.

<details>
<summary>Generation prompt</summary>

Original stylized fantasy environment background for a side-scrolling game, ultra-wide cinematic panorama in 2.5:1 aspect ratio. A perpendicular side elevation in an enchanted mountain world at midnight. Sky is the colour of inky midnight navy with countless fine diamond stars, a huge distant lavender wispy Milky Way rising up behind dramatic snow-capped indigo peaks, tiny shooting stars, wisps of brilliant lilac blue mist in the valleys and distant glint of tiny lights from a magical turreted castle on the high mountainside near the right edge. A delicate pale silver crescent moon in the high right sky. Frame left with a ruined slender gothic archway and a few ancient crumbling stone pillars with ivy, another broken pillar and a tree silhouette on far right. NO buildings or structures in the middle 70% of the image. Far mountains recede in hazy atmospheric painterly layers. Foreground: one single perfectly horizontal broad flat ancient stone causeway directly across the entire bottom of the image from edge to edge, PARALLEL to the lower picture border, seen in side view slightly from above so we see the top. This dark violet stone pavement occupies exactly the BOTTOM QUARTER of the image, between y=75% and y=100%, flat and uninterrupted, broad flagstones with fine joints, with subtle silver sky light reflected on the smooth dark top surface, enough space for a character to walk left to right. A few small glowing flowers only at extreme outer corners. No railing, no steps, no posts or obstacles across the walking surface. No road or path going into the distance. Exquisitely detailed hand painted widescreen fantasy scenery with inked cel shading, luminous night air, restrained cool purple tones. Dreamy and spacious. No people, no creatures, no characters, no magic circles, no letters, no title, no UI, no watermark, no borders.

</details>
