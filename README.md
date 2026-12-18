# Domaine XXV — Atelier de materiais

Configurador de materiais para a cozinha e a casa de banho comum do 1.º andar da moradia Domaine XXV, em Oliveirinha, Aveiro.

Aplicação Next.js com panoramas 360° em ecrã completo, adaptada a computador, iPad e telemóvel. Permite escolher três ambientes ou combinar acabamentos por elemento, consultar as fichas dos materiais e guardar propostas.

## Desenvolvimento

Requer Node.js 20.9 ou superior.

```sh
npm ci
npm run dev
```

Pré-visualização em `http://127.0.0.1:8791`.

```sh
npm run build
npm start
```

O build gera a aplicação Next.js em `.next/`. O comando `npm start` usa a porta definida em `PORT` ou a porta 8791.

## Publicação no Vercel

Importar este repositório com a framework **Next.js**, diretório raiz `./`, instalação `npm ci` e build `npm run build`. As definições estão em `vercel.json`. As sessões e os pedidos precisam de uma base de dados e de uma palavra-passe de administração. Consulte a secção de pedidos por divisão.

A integração GitHub/Vercel publica as alterações da branch `main`. Não enviar `node_modules`, `out`, `.next`, ficheiros `.env` ou pastas locais de trabalho para o repositório.

## Funcionalidades

- Cozinha e casa de banho com escolhas independentes.
- Ambientes Areia Natural, Grafite & Carvalho e Luz & Contraste.
- Escolha de acabamentos para frentes, bancada, placa entre móveis, pavimento e puxadores da cozinha; paredes, duche e pavimento da casa de banho.
- Ambas as divisões abrem no zoom mínimo. A cozinha aproxima ao editar; a casa de banho mantém o zoom mínimo e a direção da câmara.
- Sessão atual conservada no separador; propostas guardadas no navegador.
- Exportação de sessão JSON, imagem JPEG, panorama 360° e apresentação HTML autónoma com as duas divisões.

As propostas guardadas localmente não são sincronizadas entre dispositivos ou domínios. Para transferir uma proposta, exportar e importar a sessão JSON. A apresentação HTML pode ser enviada ao cliente e aberta sem instalar uma aplicação.

## Estrutura

- `app/`: páginas, metadados e estilos responsivos.
- `components/Atelier.jsx`: interface React e gestão das escolhas.
- `lib/`: visualizador WebGL, geometria, catálogo, sessões e exportação.
- `public/assets/`: panoramas aprovados, detalhes e amostras dos materiais.
- `scripts/prepare-viewer.mjs`: prepara o visualizador usado nas apresentações exportadas; executado automaticamente antes do desenvolvimento e build.

## Materiais e imagens

O catálogo baseia-se no dossier Domaine XXV de três kits de materiais. A imagem é uma simulação: cores, texturas, juntas e acessórios devem ser confirmados com as amostras físicas, fichas dos fabricantes e projeto.

Os panoramas WebP são preservados na resolução original. Os detalhes aprovados da cozinha corrigem o pavimento, puxadores, placa contínua entre móveis e acessórios. Apenas os recursos da divisão selecionada são carregados; os da outra divisão são obtidos ao navegar para ela.

## Sessões por cliente, catálogo e pedidos externos

- `/nome` abre a sessão de um cliente: catálogo por divisão (dados em `data/` e imagens em `public/catalog/`, copiados do CatalogoMoradias; o catálogo vive agora só neste projeto), escolhas guardadas no servidor, sem preços visíveis, e caixa de alterações externas.
- `/admin` (palavra-passe): cria sessões, copia o link, liga ou desliga materiais no catálogo de cada cliente, vê preços e desvio face ao plafond unitário, e trata os pedidos externos.
- Os pedidos externos chegam ao painel tal como o cliente os escreveu (texto cru, com a divisão), sem processamento por IA.

## Pedidos por divisão

Em cada panorama, **Pedir alteração** abre a caixa de texto da divisão atual. O mesmo botão aparece no painel de materiais. O rascunho fica nesse separador, separado por cliente e divisão. O envio é explícito e associa o texto à sessão, divisão e vista. O histórico apresenta os pedidos da divisão e permite consultar os restantes. Uma mensagem enviada pede a análise do consultor e não modifica a imagem 360°.

Em `/admin`, abrir o cliente para consultar os pedidos, filtrar por divisão e voltar ao panorama. O estado é visível ao cliente. A nota interna de cada pedido é exclusiva do consultor. Quem possuir o endereço de uma sessão pode ler os respetivos pedidos, por isso deve usar-se um endereço separado para cada cliente.

Em desenvolvimento com Node 22.13+ e sem ligação a PostgreSQL, a primeira abertura da aplicação importa `.data/store.json` para `.data/store.sqlite`. A importação preserva o JSON original. Os registos seguintes ficam na base SQLite. `DATA_FILE` pode apontar para um JSON de teste e a base correspondente será criada ao lado. Versões antigas do Node sem SQLite conservam o modo JSON. No Vercel, é necessário configurar `DATABASE_URL` ou `POSTGRES_URL` para o Neon, além de `ADMIN_PASSWORD` e, de preferência, `SESSION_SECRET`. A tabela `change_requests` é criada ou atualizada na primeira utilização. Os dados locais e de produção são independentes.

## Vista 3D da moradia

- `public/models/casa.glb` (23 MB): modelo do FBX `Moradia25-estudo-v25`, sem rua nem vizinhança, simplificado e comprimido (meshopt). 162 materiais com nomes estáveis, por exemplo `Cozinha V07 | lacado branco acetinado`. Unidades em centímetros; R/C a y=0, piso 1 a y≈300, sótão a y≈600.
- `components/Casa3D.jsx`: visualizador three.js com corte por piso (`cutY`) e foco de câmara. `/3d?cut=262&cam=x,y,z&look=x,y,z` serve para afinar vistas.
- `lib/views.js`: pisos e câmara por divisão. Só a sala e a cozinha têm câmara própria; as restantes abrem no piso respetivo.
- Ainda por fazer: aplicar à malha o material escolhido (mapa material do modelo → componente do catálogo, por divisão) e afinar as câmaras das restantes divisões.

### Qualidade da cozinha

A cozinha abre numa vista ampla (118°), com o catálogo fechado. Os círculos abrem cada material, incluindo os puxadores; «Vista geral» repõe a orientação e o afastamento inicial. Os acabamentos só mudam ao clicar. «Registar» mantém o funcionamento existente de guardar a escolha para a divisão.

O visualizador pede primeiro o panorama HD da divisão atual, com até 5760 × 2880 píxeis. A resolução adapta-se à memória e aos limites gráficos. A barra de entrada desaparece depois do primeiro desenho em 360°. Uma imagem mais pequena serve de recurso em caso de falha. A troca de acabamentos conserva a imagem anterior até à conclusão do novo render.

O campo de entrada e os endereços aceitam maiúsculas, acentos e espaços. No painel do consultor, «Repor materiais originais» limpa as escolhas de uma única sessão e conserva o histórico, os pedidos e as notas. Os rascunhos antigos ficam separados das novas escolhas. Um separador aberto antes da reposição precisa de ser atualizado antes de voltar a guardar.

Verificação: `npm test` cobre limites de memória, dispositivos 4K, máscaras de puxadores, composição sem `Canvas.filter`, mudanças canceladas e recuperação de um acabamento em falta. `npm run build` verifica a compilação de produção.

Limite visual: as imagens HD existentes foram ampliadas a partir de panoramas menores; estas alterações aproveitam os ficheiros disponíveis, mas não recriam pormenor fotográfico que não existe nos originais. A atualização de renders/máscaras continua a ser feita pelos scripts de preparação de imagens.
