# Amostras de vinílico

Os três ficheiros JPG de 1024 × 1024 são amostras do catálogo da Quick-Step.
Cada nome corresponde à referência da régua. O campo `imageSource` de
`data/products.json` identifica a origem da amostra.

| Acabamento | Referência | Régua |
| --- | --- | --- |
| [Carvalho Praia Areia](https://www.quick-step.com.pt/pt-pt/vinil/blos/avspu40322_carvalho-praia-areia) | AVSPU40322 | 125,1 × 18,9 cm |
| [Carvalho Botânico Smoked](https://www.quick-step.com.pt/pt-pt/vinil/ciro/avhbu40363_carvalho-botanico-smoked) | AVHBU40363 | 63 × 12,6 cm |
| [Carvalho Cacau](https://www.quick-step.com.pt/pt-pt/vinil/blos/avspu40279_carvalho-cacau) | AVSPU40279 | 125,1 × 18,9 cm |

Na raiz do projeto, `node scripts/vinyl.mjs` prepara as texturas, as miniaturas
e as projeções panorâmicas. Para gerar apenas uma parte, passa como argumentos
uma ou mais etapas entre `textures`, `rooms` (cozinha e quarto da suíte),
`dining` e `attic`. Os recortes das réguas estão calibrados para estas amostras.

A sala e a cozinha usam a mesma escolha. Os vinílicos são exclusivos do grupo
`floor-dry`. Nas casas de banho o pavimento é sempre cerâmico.
