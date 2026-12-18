# API de visitas e gestão

[Voltar ao projeto](../README.md)

A interface usa pedidos relativos à origem da aplicação. Os pedidos com corpo usam `application/json` em UTF-8. As rotas verificam a origem nas escritas do navegador, contam os bytes recebidos e aceitam um objeto JSON por operação.

As respostas tratadas pela API incluem `Cache-Control: private, no-store` e uma referência única em `X-Request-Id`. Para comunicar uma falha basta indicar essa referência e a hora. Evitar enviar a palavra-passe, cookies ou o texto de pedidos de clientes.

## Visita

O parâmetro `:slug` é o endereço da sessão. A leitura normaliza maiúsculas, acentos e espaços. Qualquer pessoa com o endereço pode consultar e editar a visita.

| Método | Caminho | Resultado |
| --- | --- | --- |
| GET | `/api/s/:slug` | Sessão, catálogo visível, escolhas, arquivo e pedidos |
| PUT | `/api/s/:slug/selection` | Confirma uma escolha ou remove o seu registo |
| POST | `/api/s/:slug/requests` | Envia um pedido de alteração associado a uma divisão |

### Consultar a visita

```sh
curl -i http://127.0.0.1:8791/api/s/teste
```

O objeto de resposta contém `slug`, `generation`, `rooms`, `archived` e `requests`. Cada divisão tem um identificador, grupos de produtos e um mapa `selection` indexado por elemento. O servidor constrói os campos permitidos para cada produto. Os preços e as notas do consultor ficam fora desta resposta.

### Confirmar uma escolha

Exemplo para uma sessão local de ensaio. A versão e o produto vêm da leitura mais recente. O limite do corpo é 4 KiB.

```js
const url = 'http://127.0.0.1:8791/api/s/teste';
const response = await fetch(url);
if (!response.ok) throw new Error('Verifique a sessão local de ensaio.');
const { rooms, generation } = await response.json();
const room = rooms.find((item) => item.id === 'cozinha');
const part = 'cabinet-front';
const group = room.groups.find((item) => item.part === part);
const before = room.selection[part] ?? null;
const option = group?.products.find((item) => !item.sample && item.id !== before);
if (!option) throw new Error('Não há outra opção disponível.');
const saved = await fetch(url + '/selection', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ room: room.id, part, product: option.id, before, generation }),
});
const result = await saved.json();
if (!saved.ok) throw new Error(result.error);
console.log(result.selections[room.id][part]);
```

- `generation` identifica a versão da sessão desde a última reposição. Serve para detetar separadores desatualizados.
- `before` é a referência que o utilizador viu antes de editar ou `null` se ainda não havia registo. O cliente atual envia sempre este campo. Clientes antigos que o omitam perdem a deteção de conflitos anteriores ao início do pedido.
- `product` é uma referência autorizada. Enviar `null` limpa uma escolha ativa. Registar o identificador da amostra original conta como uma escolha explícita.
- A confirmação devolve `slug`, `selections` e `archived`. Repetir a mesma escolha não duplica o histórico. Se houver conflito, voltar a ler a sessão antes de pedir nova confirmação.
- Uma atualização de vários elementos é uma sequência de confirmações independentes. Cada elemento confirmado fica guardado mesmo que o seguinte falhe.

### Pedir uma alteração

Enviar `room`, `scene`, `text`, `generation` e um `id` criado com `crypto.randomUUID()`. A vista, quando indicada, deve pertencer à divisão. O texto deve ter entre 5 e 2 000 caracteres após a remoção dos espaços exteriores. O corpo admite até 16 KiB.

Um pedido novo devolve `201`. Em caso de interrupção, repetir com o mesmo identificador e conteúdo devolve `200` se já tiver sido recebido. Reutilizar o identificador com outro conteúdo devolve `409`. O limite de 50 pedidos por sessão inclui os pedidos já analisados.

## Área do consultor

| Método | Caminho | Operação |
| --- | --- | --- |
| POST | `/api/admin/login` | Entrar com `password` ou terminar a sessão com `logout: true` |
| GET, POST | `/api/admin/sessions` | Listar ou criar uma sessão com nome e endereço opcional |
| GET | `/api/admin/sessions/:slug` | Consultar o catálogo de gestão, os pedidos e o histórico |
| PATCH | `/api/admin/sessions/:slug` | Alterar nome, notas ou disponibilidade de um material |
| DELETE | `/api/admin/sessions/:slug` | Eliminar a sessão e os seus dados associados |
| PATCH | `/api/admin/requests/:id` | Alterar o estado ou a nota interna de um pedido |

As operações de gestão exigem o cookie assinado do consultor. O cookie tem `HttpOnly`, `SameSite=Strict` e, em produção, `Secure`. Terminar a sessão remove o cookie do navegador.

Para alterar a disponibilidade de um material, enviar `allow` com `room`, `product` e `on` booleano. A reposição das escolhas é uma operação separada na mesma rota PATCH. Exige `action` igual a `reset-selections`, o endereço exato em `confirm` e a versão atual em `generation`. A aplicação conserva pedidos, notas e histórico.

Os estados de pedido admitidos são `novo`, `em análise`, `aprovado` e `recusado`. O campo `adminNote` é exclusivo da gestão.

## Erros e limites

A resposta de erro inclui `code` para o programa e `error` para a pessoa. Por exemplo, uma gravação em conflito pode devolver o seguinte objeto com estado HTTP 409.

```json
{
  "code": "selection_conflict",
  "error": "Esta escolha mudou noutro dispositivo. Atualize a visita e confirme o material."
}
```

| Estado | Ação do cliente |
| --- | --- |
| 400, 413, 415 | Corrigir os campos, reduzir o tamanho ou verificar o formato do corpo |
| 401 | Iniciar ou renovar a sessão de consultor |
| 403 | Verificar a origem da página |
| 404 | Confirmar o endereço ou o identificador |
| 409 | Rever a escolha, a versão da sessão ou o pedido original |
| 429 | Para `rate_limited`, respeitar `Retry-After` em segundos. Para `request_limit`, contactar o consultor. |
| 500, 503 | Guardar a referência de diagnóstico e tentar novamente mais tarde |

Os limites por janela são 90 leituras, 180 gravações de materiais e 20 envios de pedidos por minuto, além de 10 tentativas de entrada por cinco minutos. Terminar a sessão continua disponível. No Vercel, o contador usa uma chave derivada do endereço indicado pela [plataforma](https://vercel.com/docs/headers/request-headers). Em desenvolvimento local, os pedidos partilham o limite por operação.

A [política de conteúdo](../proxy.js) autoriza os scripts das páginas com um valor novo por resposta, seguindo o [modelo de renderização dinâmica do Next.js](https://nextjs.org/docs/app/guides/content-security-policy).
