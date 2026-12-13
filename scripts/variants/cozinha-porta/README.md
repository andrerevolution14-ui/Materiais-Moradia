# Porta da sala vista da cozinha

A [captura da porta anterior](origem.png) serviu de base à [referência em carvalho natural](referencia.png), criada com o gerador de imagens integrado. Ao projetar a referência no panorama, o programa acrescenta três dobradiças cilíndricas visíveis na junta esquerda. O preto acetinado acompanha o acabamento do puxador. Os nove acabamentos mantêm a mesma abertura e as mesmas ferragens. O carvalho natural aparece na pré-visualização inicial. Só a ação de registar guarda a escolha do cliente.

As ferragens e os acabamentos são ilustrativos. Confirmar o modelo e as cores com o fornecedor.

## Reprodução

Na raiz do projeto, executar `node scripts/kitchen-door.mjs`. O programa usa a referência em carvalho para projetar a folha e a junta na vista de 360°. Para os lacados, separa a luz do veio da madeira e conserva os reflexos do metal e a sombra do puxador.

O resultado inclui os recortes transparentes em `public/pano/ia/cozinha/atelier/interior-door--*.webp` e as amostras em `public/catalog/previews/cozinha-porta-*.webp`. A aplicação usa os recortes no panorama. As imagens de origem ficam fora da pasta pública.

Para validar o encaixe e os acabamentos, executar `node --test tests/kitchen-door.test.mjs`.

## Instruções usadas no gerador de imagens

> Edit this reference photograph as a high-end photorealistic architectural photograph of this exact doorway in a Portuguese home. Keep the identical tall portrait crop, camera and framing as supplied. The door is half open at this EXACT angle with its top right corner higher and bottom right corner lower than the left. Keep all four leaf corners at the original positions (23% from left at 12.4% from top, 89% at 9.9%, 87% at 86.6%, 24% at 82%). Do not straighten, resize, move or close the leaf. The narrow open space around the door, floor, black wall to the left, corner of the sofa, right white cabinet and ceiling stay exactly where they are.
>
> Upgrade just the door to a beautifully crafted contemporary flush interior door in natural European oak, pale warm honey beige, silky satin low-sheen finish, subtle fine mostly straight VERTICAL oak grain, natural quiet variation, delicate pores and convincing scale. Plain flat door slab. NO panels, no lines, no stripes, no grooves, no raised moulding. Completely concealed recessed hinges on the left: NO visible hinges, no exposed metallic rectangles or plates, just a narrow perfectly natural dark reveal/shadow between leaf and matching jamb. Subtle real edge rounding, gentle narrow highlight and visible thickness on right edge with believable shadow in the opening. The handle is in exactly the original place (round rose centre at 83% x 52.3%), horizontal pointing left. A designer satin black metal lever, slim but substantial rounded cylinder on a low-profile circular black rosette, in sharp focus with a slender highlight on the upper edge, visible spindle, soft real cast shadow on the oak below and to the right of the lever. No keyhole. Gentle warm afternoon daylight spilling from the left with a few soft-edged irregular patches of sunlight across the left third of the door. Preserve warm interior bounce, realistic contrast and neutral midtones so the oak keeps its natural hue. Avoid flat or uniform colour, strong orange tint, bands, artificial noise, fiery hot spots, CGI or painterly texture. Razor sharp architectural product photography with all door details in focus. No text, no marks, no people, no added decor. Very high resolution. Portrait 1:2.
