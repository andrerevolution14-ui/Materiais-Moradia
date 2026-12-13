# Resguardo da casa de banho da suíte

O panorama original conserva a grelha até à escolha de um resguardo. Ao escolher um dos três modelos, o configurador mostra um painel fixo à direita, com entrada à esquerda. A posição é uma proposta visual. As medidas do vão, a largura útil de passagem e a fixação precisam de confirmação em obra.

| Modelo | Perfil | Largura × altura |
| --- | --- | --- |
| Aqua | Preto | 120 × 195 cm |
| Aqua | Cromado | 120 × 195 cm |
| Lis | Dourado | 120 × 200 cm |

## Imagem de referência

O [fundo do duche sem os perfis antigos](duche.png) foi criado com o gerador de imagens integrado a partir da zona do duche no panorama da suíte. O recorte de origem começa em (2220, 1080) e mede 760 × 980 píxeis na esfera de 5760 × 2880. Serve para recuperar os detalhes que a estrutura antiga tapava. A projeção do vidro, o perfil, a barra e o reflexo no espelho são calculados separadamente, para permitir a troca de acabamentos.

### Instruções usadas no gerador

> This is an exact clean plate for an interactive, layer-based Portuguese interiors configurator, in an equirectangular projected camera. Edit only the shower enclosure in the supplied bathroom image. Remove BOTH black grid shower screens entirely, including all their vertical profiles and horizontal bars, all of their glass and reflections, and both small amber bottles on the right. Leave an open shower, WITHOUT ANY partition, glass, support rod, shelf, curb or door, so the pale marble wall and off-white tray can be seen behind the removed screens. Reconstruct the small portion of the round overhead shower head hidden by a vertical profile. KEEP the dark circular rain shower head, its wall fitting, hand spray, exact hose path, round black control, fine dark linear drain, and partial white toilet exactly as in the source image. Keep the EXACT original camera angle and unusual curved lines, aspect ratio 760:980, position, corner, framing, scale, geometry and crops on every side. Do NOT straighten, move, zoom or recompose. Match the same light warm ivory lightly veined limestone and ceiling lights. Subtle shadows and sharp photographic textures. Do not add anything to the room. No text, no people, no added fixtures. This plate is for filling only the small areas once covered by the old screen when a visitor selects a real transparent panel.

## Vidro e ferragens

O gerador de imagens integrado recebeu uma vista do Aqua cromado com a parede de origem e o pavimento Urban Bege. A [referência do vidro](vidro-cromado.png) tem 1100 × 1430 píxeis. A vista foi projetada a −0,275 rad na horizontal e −0,172 rad na vertical, com distância focal de 1120 píxeis no enquadramento de 900 × 1170.

O ficheiro `scripts/banho-suite-resguardo.mjs` usa a referência para a barra, a fixação, o perfil e os reflexos. A transparência deixa ver os materiais que o cliente tem selecionados. As três versões simulam a luz desta divisão e adaptam a tonalidade e a altura ao modelo. O desenho das ferragens é ilustrativo.

### Instruções usadas para o vidro

> Edit this image. This is a material and optics reference for an architectural configurator, not a redesign. Keep EXACTLY this bathroom perspective, 900:1170 portrait composition, crop, sizes, warm light, limestone wall and beige floor, the black shower, round valve, hose, drain and partial toilet. Change ONLY the existing single clear glass shower partition and its fittings so they look like a high-end real photograph of installed architectural glass. Keep all four corners, position and height fixed. Replace the artificial computer-drawn outline and fake flat white square with a real 6 mm clear low iron toughened pane. Very subtle natural double reflection of a softly lit narrow frosted window with charcoal frame on the right half of glass, hints of reflected warm overhead light, delicate glints and a bit of cool absorption, very real, clean, dry and transparent. Slim optically polished cut edges on the exposed upper and left sides showing alternating dark/light specular highlights. Thin clear silicone seal and contact shadow where bottom sits on floor. At far right a slim photorealistic mirror-polished chrome channel, with real nuanced metallic reflections from warm room lighting and dark silver shadows touching the wall. Top left keep the SINGLE support rod exactly where it is going into the back wall. Replace synthetic looking blocks with a real detailed small polished chrome glass clamp, matching slim round chrome rod and wall plate. Precise joined components, soft shadow behind bar. Do not frame the left or upper glass edge in metal. No other hardware, handles or additions. No steam, drops, grime, decor, lights, shelves, people, letters or graphics. Strictly same camera, everything outside the glass unchanged. Real estate interior photography high detail, subtle and restrained.

## Atualização dos ficheiros

Executar pela ordem indicada a partir da raiz do projeto.

```sh
node scripts/banho-suite-ceramica.mjs --resguardo
node scripts/banho-suite-ceramica.mjs
node scripts/banho-suite-pecas.mjs shower-screen shower-tray
node --test tests/suite-resguardo.test.mjs
```

A primeira etapa cria os fundos com cada cerâmica e com a parede de origem. A segunda estende o pavimento até à parede de fundo e gera a continuação que se vê através do vidro. A terceira cria os painéis, os conjuntos de duche e as bases. O configurador aplica a base escolhida sobre o pavimento e coloca o vidro à frente de ambos. A montagem usa os mesmos recortes na pré-visualização e em alta resolução.
