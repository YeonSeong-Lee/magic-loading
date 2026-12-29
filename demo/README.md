# Interactive spellbook

Run `npm run build` and serve the repository root over localhost. Open `/demo/` to try the current build. `npx playwright test tests/demo.spec.ts` exercises the editor against that build without starting a server.

## Deployment

The [Pages workflow](../.github/workflows/deploy-demo.yml) publishes the HTML, assets and library on pushes to `main`. It adjusts the import because `dist/` sits beside `index.html` in the published site. The Cloudflare Worker serves the same files at [magic-loading.yeonseong.dev](https://magic-loading.yeonseong.dev/). Only changes to the Worker or its routes need a separate `npx wrangler deploy --config demo/wrangler.jsonc`.

## Design references

- [Patatap](https://www.awwwards.com/sites/patatap) inspired the immediate response to a tap or keystroke. The circle itself is the cast button.
- [Choo-Choo World](https://www.awwwards.com/sites/choo-choo-world) inspired editing the scene in place. The live circle stays in view as you adjust the controls.

The circle is rendered by the package. The outer dial, compass points and sparks belong to the demo. The typefaces are [Cormorant Garamond](assets/cormorant-garamond-OFL.txt) and [Manrope](assets/manrope-OFL.txt), both distributed under the SIL Open Font License.

### Background artwork

[The night sky](assets/night.webp) was generated with the built-in OpenAI image tool and encoded as WebP.

<details>
<summary>Generation prompt</summary>

Ultrawide 16:9 edge-to-edge atmospheric night landscape, a matte painting background plate for an exquisitely crafted fantasy interactive artwork, no UI. A HUGE, very dark indigo-black night sky occupying 85% of the image, fading through midnight ultramarine to a muted lavender glow at the low horizon. A river of ethereal violet nebula dust, finely detailed mist and stars crosses DIAGONALLY from the middle far left edge down toward the low middle horizon and curls back up a little at the far right. Very subtle painterly wisps of peripheral clouds with soft silver violet rims at the edges. Many tiny, elegant pinprick stars varying in brightness, scattered unevenly like a real night sky, only one or two tiny diagonal distant meteor trails. A narrow silhouette of sharp, receding alpine mountain ridges at the very bottom of the composition, mist in their valleys, ridges rise up along the left corner, tiniest dark pine silhouettes against the mist. A slender quiet mirror lake in the low gap between mountains at bottom center left with a distant cold lavender reflection. Ethereal atmospheric perspective. Lyrical Japanese art direction and meticulous painted fine brushwork, moody, cinematic, deep dark shadows. Very restrained monochromatic blue violet palette, most of the sky so dark it's nearly black. Reserve enormous calm open sky in the middle and upper areas for future overlays. No moon, no planets, no shapes or circles, no characters, no buildings, no lettering, no graphics, no signs. Wide panoramic cinematic landscape.

</details>
