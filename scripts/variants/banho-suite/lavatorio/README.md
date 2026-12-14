# Lavatórios da suíte

Ver também os [lavatórios de embutir da suíte e da WC social](EMBUTIR.md).

O gerador de imagens integrado criou os elementos para esta simulação a partir da [vista original](orig-sink.jpg) e das referências de produto. Os ficheiros de trabalho ficam fora da pasta pública. Os recortes que o configurador usa mantêm o enquadramento do panorama.

A cuba branca Sanitana Urban Red tem 45 cm de diâmetro no catálogo. As cubas Studio preta e bege têm 37 cm de diâmetro e 12 cm de altura no catálogo. Ambas aparecem ampliadas na simulação, com a mesma largura e o mesmo eixo de escoamento. A imagem serve para comparar acabamentos. Para instalar as peças é necessário confirmar as medidas e o alcance da bica.

## Recriar as camadas

Executar na raiz do projeto.

```sh
node scripts/banho-suite-ceramica.mjs --lavatorio
node scripts/banho-suite-pecas.mjs basin
node --test tests/suite-bathroom.test.mjs
```

O primeiro comando repõe o revestimento atrás da torneira de origem para cada cerâmica. O segundo gera as torneiras altas, as cubas com reflexos e sombras, e as miniaturas. A torneira de referência é preta. Com a seleção de uma torneira cromada, o acabamento acompanha a escolha. A BauEdge S é baixa para estas cubas. Se estiver escolhida, o configurador mostra o aviso e uma torneira alta cromada na simulação sem alterar a seleção.

## Instruções dadas ao gerador integrado

### [branco.png](branco.png)

[orig-sink.jpg](orig-sink.jpg) · `public/catalog/media/lavatorio-sanitana.4e4ed10337-1440.webp`

Edit target is the first photo. This is a precisely registered photographic plate for a Portuguese bathroom architectural configurator. Second image is the ceramic product shape reference. Keep original photo exactly 4:3 landscape and identical framing, camera and wall geometry, pixel for pixel. Replace the carved rectangular cavity with a solid flat continuous pale cream marble slab, same fine subtle veins. Keep the slab's outer edges, thickness, front and right panels, corners, their positions, the suspended wood vanity, wall, soap bottle, mirror, toilet, floor and window identical. On top put ONE realistic freestanding round white glazed ceramic countertop vessel basin matching the second photo, properly installed, no rectangular cutout. The circular sink is about 54 percent of the vanity width, a slightly tapered short broad cylinder with gently rounded sides, a smooth inward sweeping concave bowl and substantial rolled rim. See its inside from this exact perspective. Small silver chrome pop up waste cap near the inside bottom. NO overflow or tap hole. Place it in the middle under the tap, leaving marble all around it, cast a realistic contact shadow under its foot. Replace the malformed faucet with a refined contemporary tall matte black single lever mixer firmly mounted at the same place BEHIND the basin. One slim straight round upright stem and a thin straight spout visibly extending forward to hover above the basin interior with sufficient clearance, pointing left in the photo. Realistic reflection in the existing mirror. Morning daylight in the window, soft warm ceiling light, varied natural highlights on the glossy porcelain, gentle creamy bounced light, delicate occlusion and graduated shadows. Photorealistic shot from a high-end design magazine. No writing or graphics, no extra objects, no people, no water. Do not straighten, pan, zoom or change the bathroom.

### [preto.png](preto.png)

[branco.png](branco.png) · `public/catalog/media/v5-89049184.38fb5ff5fb-1280.webp`

Modify ONLY the white round ceramic vessel basin in the FIRST picture and its own reflection in the mirror to match the round Studio basin in the SECOND picture. This is a precisely registered product variant in an architectural panorama. Keep EXACTLY the same camera, crop, framing, perspective, EVERYTHING outside the basin including the tap, pump bottle, walls, mirror and vanity geometry, marble countertop, door, window, cabinet and original warm daylight. Studio is a 37 cm diameter, 12 cm tall vessel basin (vs 45cm in first image). It should therefore be 82% the width of the existing white bowl on the same axis, centered under the existing spout, on top of the stone. Perfectly round cylindrical countertop bowl with almost straight sides, a delicate very thin rim, smooth rounded inner corners to a shallow sloping flat bottom with small matching ceramic pop-up drain cap directly beneath the spout. Realistic cast and contact shadow under its foot, highlights and subtle soft gradients from window on the inside, exquisite rim reflections, extraordinary realism, dry and clean. NO text, no writing or graphics, no props, no water. DO NOT change the size or shape of the countertop or the black tap. Glaze of the Studio sink is deep matte black ceramic inside and outside, with soft cool reflected highlights and narrow warm rim highlights, shadow detail. Distinct dark grey inner bowl and black matching cap with fine ring around it. Show the inside of the bowl clearly and also make the reflection of the bowl black.

### [bege.png](bege.png)

[branco.png](branco.png) · `public/catalog/media/v5-89049188.7edec6bf9a-1280.webp`

Modify ONLY the white round ceramic vessel basin in the FIRST picture and its own reflection in the mirror to match the round Studio basin in the SECOND picture. This is a precisely registered product variant in an architectural panorama. Keep EXACTLY the same camera, crop, framing, perspective, EVERYTHING outside the basin including the tap, pump bottle, walls, mirror and vanity geometry, marble countertop, door, window, cabinet and original warm daylight. Studio is a 37 cm diameter, 12 cm tall vessel basin (vs 45cm in first image). It should therefore be 82% the width of the existing white bowl on the same axis, centered under the existing spout, on top of the stone. Perfectly round cylindrical countertop bowl with almost straight sides, a delicate very thin rim, smooth rounded inner corners to a shallow sloping flat bottom with small matching ceramic pop-up drain cap directly beneath the spout. Realistic cast and contact shadow under its foot, highlights and subtle soft gradients from window on the inside, exquisite rim reflections, extraordinary realism, dry and clean. NO text, no writing or graphics, no props, no water. DO NOT change the size or shape of the countertop or the black tap. Glaze of the Studio sink is soft matte cappuccino beige taupe ceramic, muted light mushroom brown warm sandy beige outside AND inside following the product sample, distinctly a few tones darker than the cream marble, subtle fine satin finish. Also change the bowl reflection in the mirror to beige. Maintain realistic tonal separation and definition of the center waste cap.

### [cromado.png](cromado.png)

[branco.png](branco.png) · `public/catalog/media/torneira-hao.c51ad6e820-1440.webp`

Change ONLY the tap and its mirror reflection in the first image to polished silver chrome. Same EXACT placement, orientation, full height and width as the black faucet already there. Photograph this as the tall Sensea Hao single lever chrome faucet in the second product image, slender shaft, thin top lever and slim spout aimed towards the center of the bowl with a slight downward curve at end. Beautiful deep contrast mirror-polished real silver chrome with reflective highlights of the room on the shiny cylindrical body. Everything else MUST be identical, exact same sink, walls, mirror, soap dispenser, countertop, camera, scale, color, lighting, viewpoint, no shifted pixels, no water, no text. High-end photorealistic architectural detail.

### [tampo.png](tampo.png)

[branco.png](branco.png)

Create a clean registered background plate. Edit this exact supplied photo, 4:3 landscape, zero reframing. Remove ONLY the white round ceramic bowl, its drain, and black water faucet, and both of their reflections in the mirror and their shadows on the marble. The result is a pristine flat UNBROKEN solid marble vanity top from front to back without a sink, holes or faucet, bright warm daylight, subtle vein detail consistent with the rest of the top. In the mirror the small black frame and the existing reflected window must continue cleanly behind the removed faucet into the rest of the room. Keep the existing white soap bottle with black pump in its exact position at left, keep the same reflection of that soap bottle. Preserve the perspective and location of all corners of the counter, the existing height and thickness of the stone slab, cabinet, toilet, walls and colors. Exact same proportions and camera, no additional elements. No text.
