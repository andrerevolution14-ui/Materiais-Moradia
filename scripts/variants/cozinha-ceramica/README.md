# Cerâmica da cozinha

A [imagem de origem](origem.png) mostra a composição anterior da cozinha no panorama. O gerador de imagens integrado produziu a [referência de luz e relevo](referencia.png), que o cliente escolheu como modelo para os três acabamentos.

Sete acabamentos mostram quatro peças na frente do nicho, sem juntas horizontais. As laterais acompanham a profundidade da bancada. A paginação é ilustrativa. As fichas mantêm os formatos de venda de Urban Bege (30 × 60 cm), Onix Verde (25 × 50 cm), Compacto Branco (25 × 50 cm) e Bali Azul (20 × 50 cm). Urban Branco, Bali Grafite, Rosa antigo e Terracota ficam disponíveis apenas para apresentar escolhas já registadas.

As duas opções com efeito de mármore mostram uma placa contínua sem juntas na frente. Negro e ouro usa a pedra do panorama original da cozinha. Branco e ouro usa o desenho da chapa Calacatta do catálogo com os veios dourados realçados. Ambas são simulações sem referência comercial, tal como Verde sálvia, Azul petróleo e Carvão. Confirma o acabamento com a amostra física.

## Reprodução

Na raiz do projeto, `node scripts/kitchen-grout.mjs` aplica as texturas à referência comum e projeta o nicho na cozinha. Produz as amostras, as imagens WebP para a pré-visualização e o panorama HD, a máscara partilhada e o recorte da torneira original. A opção `--slabs` atualiza apenas as duas placas com efeito de mármore.

Para as bancadas, `node scripts/kitchen-worktop.mjs` prepara as nove amostras e as seis novas variantes, incluindo a chapa Et Marquina e cinco simulações. Um recorte protege os acessórios originais. Outro permite que o revestimento selecionado desenhe os seus próprios acessórios por cima da bancada. O ficheiro `data/ia-variants.json` liga cada acabamento à sua imagem. O navegador aplica o lava-loiça e a torneira a seguir à cerâmica.

Para validar os ficheiros, executar `node --test tests/kitchen-ceramic.test.mjs`.

## Instruções usadas no gerador de imagens

> Use the provided image as the precise edit target. Produce a photorealistic architectural detail photograph of this exact Portuguese kitchen backsplash recess with the exact same camera and geometry. Horizontal panoramic crop, match reference aspect ratio (1050 x 370, about 2.84:1). Don't change the framing, cabinet fronts, handles, side reveals, white counter, sink or tap. This will serve as a lighting and surface reference for a 360 material configurator. The top LED and the counter edges should hit the SAME places as in the original. The backsplash is one single horizontal course of four LARGE square cream sand porcelain faces with an incredibly fine continuous 1.5mm pale warm joint between them, no horizontal joint. Beautiful soft low-sheen stoneware, warm off-white porcelain inspired by natural pale fine limestone, no marble veins, soft irregular cloudy calcareous texture, a few very fine pores and subtle interesting character up close. Realistically recessed plane behind the upper wall cabinets. Integrated warm diffuse white LED strip washing down the back wall, soft continuous falloff and real soft shadows under cabinet overhang, understated ambient occlusion where side and rear faces meet and where the wall meets the worktop. Beautifully microdetailed believable tactile product photography in warm daylight. Refine the same existing accessories and their natural contact shadows: small aloe in a white matte ceramic pot on the far left, single wooden spoon in a little ceramic pot, warm pale oak chopping board with rounded edges, two elegant amber and olive oil bottles on the right, all at the exact same locations and scale. Do not add any object or decoration. No text, no watermarks, no people. No dark grout, no rectangular brick pattern, no orange tint.
