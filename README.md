# Domaine XXV · Atelier de materiais

Configurador de acabamentos de uma moradia em Oliveirinha, Aveiro. A visita reúne nove panoramas de sete divisões, uma vista 3D e um painel de acompanhamento para o consultor.

Quem visita a casa pode experimentar um acabamento, comparar com a imagem original e confirmar a escolha. A equipa acompanha os registos, gere os materiais disponíveis em cada divisão e responde a pedidos de alteração.

[Contrato da API](docs/api.md) · [Testes de armazenamento](tests/server-storage.test.mjs) · [Verificação da aplicação compilada](scripts/verify-release.mjs)

## Verificar uma cópia do projeto

Usar Node.js 24 ou superior e npm. Para executar a verificação completa numa cópia limpa bastam dois comandos.

```sh
npm ci
npm run verify
```

O processo verifica a formatação do servidor, executa os testes, compila a aplicação e inicia uma instância temporária em `127.0.0.1`. Cria duas sessões fictícias, testa alterações concorrentes e pedidos repetidos, reinicia o servidor e confirma a persistência. Verifica também os cabeçalhos, os campos enviados ao comprador e os ficheiros JavaScript públicos. Os dados temporários são removidos no fim.

| Comando | Quando utilizar |
| --- | --- |
| `npm test` | Alterações ao catálogo, ao render ou às regras de gravação |
| `npm run format:check` | Revisão do código do servidor e dos testes associados |
| `npm run build` | Compilação de produção em `.next/` |
| `npm run verify:release` | Repetir a verificação HTTP sobre a compilação existente |
| `npm run verify` | Validação completa antes de integrar alterações |

Os testes de armazenamento exercitam as mesmas operações em PostgreSQL local com PGlite, SQLite e JSON. A integração com uma instância remota do Neon e o desempenho gráfico em dispositivos reais precisam de validação própria.

## Abrir uma visita local

1. Criar `.env.local` com uma palavra-passe exclusiva em `ADMIN_PASSWORD` e uma chave aleatória independente em `SESSION_SECRET`. Para gerar cada valor, executar `openssl rand -hex 32`. Deixar as ligações a bases de dados externas por definir.
2. Executar `npm run dev` e abrir [a área do consultor](http://127.0.0.1:8791/admin).
3. Criar a sessão **Teste** com o endereço `teste` se ainda não existir. Abrir [a visita de ensaio](http://127.0.0.1:8791/teste). Usar esta sessão para a revisão de materiais e de imagens.

Uma pré-visualização deve ter armazenamento próprio. Uma sessão separa as escolhas dentro de uma instalação. O código, as imagens e o catálogo base são comuns a todas as sessões da instalação.

## Organização

| Área | Responsabilidade |
| --- | --- |
| [Visita](components/SessionApp.jsx) e [panorama](components/Pano.jsx) | Câmara, composição das camadas, amostras e registo por elemento |
| [Regras da visita](lib/visit.js) | Rascunhos, comparação com o original e navegação entre vistas |
| [Catálogo](lib/catalog.server.js) | Referências válidas, exclusões por divisão e apresentação por perfil |
| [Rotas](app/api) e [HTTP](lib/server/http.js) | Validação, autorização, limites, erros e referências de diagnóstico |
| [Armazenamento](lib/server/store.js) | Interface comum para PostgreSQL, SQLite e ficheiros locais |
| [Consultor](components/Admin.jsx) | Disponibilidade de materiais, pedidos, notas e histórico |
| [Modelo 3D](components/Casa3D.jsx) | Geometria da moradia, corte por piso e câmara |

### O que acontece ao registar uma escolha

O rascunho identifica a sessão, a versão da visita, a divisão e o elemento. Ao confirmar, o navegador envia o valor anterior e a nova referência. O servidor valida o catálogo da sessão e confirma que a escolha continua atual. Uma alteração concorrente do mesmo elemento pode devolver `409`. A interface mantém as escolhas ainda por confirmar quando uma gravação falha.

Uma reposição cria uma nova versão da visita. Conserva o histórico, os pedidos e as notas. Um separador antigo precisa de recarregar a visita para poder gravar novamente. Desativar uma referência conserva o respetivo registo e retira a opção das novas escolhas.

### O que conta como uma escolha

A planta da moradia determina o que se guarda. O [resumo](lib/selectionSummary.js) usa os mesmos identificadores da visita. Há três casos especialmente importantes na revisão com o comprador.

| Situação na visita | Resultado esperado no resumo |
| --- | --- |
| Mudar o pavimento na cozinha e voltar a vê-lo nas duas vistas da sala | Uma única decisão em «Pavimento · sala e cozinha». A fotografia inicial mostra Carvalho Junia. |
| Manter as portas de madeira do roupeiro da suíte e acrescentar o remate em pladur | A comparação mostra a mudança de montagem, mesmo com a mesma madeira. |
| Retirar uma escolha para voltar a ver a bancada em pedra escura | A bancada volta a ficar por confirmar. Escolher «Guardar original» confirma expressamente a pedra escura. |

Os [testes do resumo](tests/selection-summary.test.mjs) verificam estas regras com o catálogo da moradia.

### Representação dos materiais

O panorama abre na melhor resolução compatível com o dispositivo e conserva a imagem anterior durante a composição. Parte dos ficheiros HD foi ampliada a partir de imagens de resolução inferior. A visita é uma simulação. A validação final das cores, juntas e acabamentos deve ser feita com amostras físicas e fichas técnicas.

O modelo em `public/models/casa.glb` usa centímetros. A rota `/3d` aceita um corte em altura e uma posição de câmara, validados em [modelView.js](lib/modelView.js). O modelo base e os panoramas são recursos distintos.

## Configuração do servidor

| Variável | Utilização |
| --- | --- |
| `ADMIN_PASSWORD` | Acesso ao painel do consultor. Sem este valor, a autenticação fica indisponível. |
| `SESSION_SECRET` | Chave para as sessões do consultor e para os limites de utilização. Usar valores diferentes por ambiente. |
| `DATABASE_URL` ou `POSTGRES_URL` | PostgreSQL via Neon. A primeira variável tem prioridade. Obrigatória no Vercel. |
| `DATA_FILE` | Caminho local opcional. Por omissão, `.data/store.json`, com SQLite ao lado quando disponível. |
| `SITE_URL` | Origem absoluta usada nos metadados de partilha. |

Sem ligação externa, o servidor local usa SQLite quando disponível. Na primeira abertura importa o JSON existente e preserva o ficheiro de origem. O modo JSON é uma alternativa local de processo único. No Vercel, a falta da ligação PostgreSQL devolve indisponibilidade para as operações que precisam de armazenamento.

O [Vercel](vercel.json) instala com `npm ci` e compila com `npm run build`. O servidor cria as tabelas e os índices necessários na primeira utilização. Verificar as permissões e a estratégia de cópias de segurança na base de dados de destino antes de publicar.

## Limites de acesso

- O endereço de visita permite consultar as escolhas e os pedidos, enviar pedidos e gravar materiais. Um nome fácil de adivinhar oferece pouca privacidade. Reservar informação sensível para canais com autenticação.
- O consultor entra com palavra-passe. A sessão assinada expira ao fim de 12 horas. A rotação da palavra-passe ou da chave invalida as sessões anteriores.
- A API de visita omite preços, notas internas e histórico de gestão. Quem tem acesso ao repositório consegue consultar o catálogo comercial em `data/` e o histórico de versões. Para manter valores comerciais confidenciais, alojá-los fora de um repositório público.
- Manter credenciais, bases de dados locais e dados reais dos compradores fora do Git.
