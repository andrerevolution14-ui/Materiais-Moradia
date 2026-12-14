# Lavatórios de embutir

O gerador de imagens integrado criou três simulações de lavatórios e uma torneira baixa a partir de [tampo.png](tampo.png) e das referências de produto do catálogo. O tampo serve de primeira imagem em todos os pedidos. Os recortes que a aplicação utiliza são ficheiros WebP projetados sobre cada panorama.

A WC social mantém a torneira na parede e permite escolher o acabamento. A suíte mostra a torneira no tampo, com o reflexo no espelho. As peças ilustram os formatos e as proporções. É preciso confirmar com o fornecedor as medidas e o recorte para cada móvel. A ficha do Mia tem indicações divergentes sobre a instalação. A simulação mostra a versão sob tampo.

## Recriar as camadas

A partir da raiz do projeto, executar

```sh
node scripts/banho-suite-pecas.mjs basin
node scripts/banho-suite-ceramica.mjs --lavatorio
node scripts/wc-social-walls.mjs --lavatorio
node --test tests/inset-basins.test.mjs tests/suite-bathroom.test.mjs tests/wc-social.test.mjs
```

As imagens da suíte ficam em `public/pano/ia/banho_suite/pecas`, as da WC social em `public/pano/ia/wc_social/lavatorio` e as miniaturas em `public/catalog/previews`. A máscara da parede deve ser atualizada sempre que mudar a seleção de cerâmicas.

## Instruções de geração

### [charm.png](charm.png)

Referência de produto `public/catalog/previews/v5-83856274.0564d0ba07-640.webp`

Image 1 is the exact edit target, a registered 4:3 architectural render for a bathroom configurator. Image 2 is the real sanitaryware product, a shape reference. Replace ONLY the horizontal surface of the rectangular vanity top in image 1 with a glossy porcelain white integrated recessed washbasin from image 2. A single large recessed bowl, an integral part of the top and BELOW its surface. Make it unmistakably recessed with a visible curved inside, glossy gradients and an actual small polished chrome circular drain cap at the bottom, half visible looking down. Like the Charm reference, elongated oval bowl with one smooth continuous curve, three discreet round overflow holes in a row at its back inner wall, integrated molded ceramic lip very slightly raised along the rear and back half of the two ends of the top. Rounded flat front edge. The original marble fascia below stays. Strictly leave the exterior countertop silhouette, shape of the front and side panels, mirror, soap dispenser, wood cabinet, floor, walls and existing room and framing EXACTLY unchanged. No faucet, no hole for the mixer: separate faucet will be composited into image later. Leave a flat blank strip at the rear under the mirror for the future tap. Center the bowl at 52% of image width at 45% of height. Bowl opening is about 51% of the entire image width. Stay absolutely faithful to the camera angle, perspective, focal length, edges and dimensions of image 1 (1448x1086). Warm afternoon window light and sharp natural specular reflections, soft ambient shadows inside the cavity. High-end photorealistic architectural photography. No freestanding vessel, no new fixtures, no water, no writing or graphics, no grid, no people. No change of viewpoint or crop.

### [easy.png](easy.png)

Referência de produto `public/catalog/previews/v5-92575881.84bcd4e84a-640.webp`

Image 1 is the exact edit target, a registered 4:3 architectural render for a bathroom configurator. Image 2 is the real sanitaryware product, a shape reference. Replace ONLY the horizontal surface of the rectangular vanity top in image 1 with a glossy porcelain white integrated recessed washbasin from image 2. A single large recessed bowl, an integral part of the top and BELOW its surface. Make it unmistakably recessed with a visible curved inside, glossy gradients and an actual small polished chrome circular drain cap at the bottom, half visible looking down. Like the Easy reference, modern wide rectangular bowl with gently rounded inside corners, a single small round chrome overflow, contemporary curved sloping sides, integrated low-profile squared white glazed ceramic ledge on all four sides, slender glossy white rim just raised at the front of the top. Front fascia below stays. Strictly leave the exterior countertop silhouette, shape of the front and side panels, mirror, soap dispenser, wood cabinet, floor, walls and existing room and framing EXACTLY unchanged. No faucet, no hole for the mixer: separate faucet will be composited into image later. Leave a flat blank strip at the rear under the mirror for the future tap. Center the bowl at 52% of image width at 45% of height. Bowl opening is about 51% of the entire image width. Stay absolutely faithful to the camera angle, perspective, focal length, edges and dimensions of image 1 (1448x1086). Warm afternoon window light and sharp natural specular reflections, soft ambient shadows inside the cavity. High-end photorealistic architectural photography. No freestanding vessel, no new fixtures, no water, no writing or graphics, no grid, no people. No change of viewpoint or crop.

### [mia.png](mia.png)

Referência de produto `public/catalog/previews/v5-96182247.1e03bff1d0-640.webp`

Image 1 is the exact edit target, a registered 4:3 architectural render for a bathroom configurator. Image 2 is the real sanitaryware product, a shape reference. Replace ONLY the horizontal surface of the rectangular vanity top in image 1 with a glossy porcelain white integrated recessed washbasin from image 2. A single large recessed bowl, an integral part of the top and BELOW its surface. Make it unmistakably recessed with a visible curved inside, glossy gradients and an actual small polished chrome circular drain cap at the bottom, half visible looking down. Like the Mia product, rounded rectangular undermount basin with a horizontal slot overflow centered on the rear inner wall. The opening is cut in the original marble, showing a slender vertical polished inner edge about 2cm thick with softly rounded corners and proper cast shadow beneath the lip. Glossy white inset bowl mounted directly UNDER the stone cut-out, no rim above the surface whatsoever. Preserve all surrounding original marble including top. Strictly leave the exterior countertop silhouette, shape of the front and side panels, mirror, soap dispenser, wood cabinet, floor, walls and existing room and framing EXACTLY unchanged. No faucet, no hole for the mixer: separate faucet will be composited into image later. Leave a flat blank strip at the rear under the mirror for the future tap. Center the bowl at 52% of image width at 45% of height. Bowl opening is about 51% of the entire image width. Stay absolutely faithful to the camera angle, perspective, focal length, edges and dimensions of image 1 (1448x1086). Warm afternoon window light and sharp natural specular reflections, soft ambient shadows inside the cavity. High-end photorealistic architectural photography. No freestanding vessel, no new fixtures, no water, no writing or graphics, no grid, no people. No change of viewpoint or crop.

### [bauedge.png](bauedge.png)

Referência de produto `public/catalog/previews/torneira-bauedge-cromada.df9638f339-640.webp`

Use image 1 as a strictly registered edit target, integrating only the tap shaped like image 2 onto the flat countertop. Exact same camera and same 1448x1086 4:3 crop. Mount ONE compact low chrome basin mixer, a single lever with the BauEdge S silhouette shown in image 2. Center of round foot resting on the stone at 57% from the left and 35.6% from the top of the original image, just in front of the mirror, to the right of the soap dispenser. A chrome pillar about 5% of the image width and only 14% of image height, spout projecting diagonally to the bottom left, towards the viewer and the center of the worktop. Short flat angular nozzle with a downward aerator. Show the reflection behind this one tap in the existing wall mirror, clean highlights, realistic contact shadow. Leave the entire ivory stone slab FLAT AND EMPTY exactly as it is, we will add the sink separately. Keep every other object, mirror, wall, lighting and framing EXACTLY as in image 1. No hole, no basin, no text, no people, no graphics, no extra objects. Premium photoreal photograph.
