# Weather App

Aplicação de estudo para consultar as condições meteorológicas atuais por cidade, com interface responsiva em glassmorphism. A integração com a OpenWeatherMap passa pelo backend, mantendo a chave da API fora do navegador.

## Executar localmente

Requisitos: [Node.js 24 LTS](https://nodejs.org/en/about/previous-releases), npm e uma [chave da OpenWeatherMap](https://home.openweathermap.org/users/sign_up).

Na pasta do projeto:

```sh
npm ci
cp -n .env.example .env
```

Abra o `.env` e substitua `sua_chave_aqui` pela sua chave. O comando de cópia preserva um `.env` que já exista.

```sh
npm start
```

Acesse [http://localhost:3000](http://localhost:3000). Para desenvolvimento com reinicialização automática:

```sh
npm run dev
```

| Variável | Uso |
| --- | --- |
| `OPENWEATHER_API_KEY` | Obrigatória. Chave utilizada somente pelo servidor. |
| `PORT` | Opcional. Porta do servidor; padrão `3000`. |

## Funcionalidades

- Busca por cidade, com país opcional: `São Luís, BR`.
- Temperatura em °C, condição atual, umidade e vento em km/h.
- Ícone meteorológico com alternativa visual quando a imagem não está disponível.
- País e horário da observação quando fornecidos pela API, no fuso do dispositivo.
- Estados inicial, carregando, sucesso e erro; última consulta preservada quando uma nova busca falha.
- Layout adaptável, rótulos visíveis, foco de teclado e respeito à preferência por movimento reduzido.

Os dados são consultados a cada pesquisa. Alertas meteorológicos e previsão para os próximos dias não fazem parte da versão atual.

## Como funciona

O frontend em HTML, CSS e JavaScript consulta `GET /api/weather?city=São%20Luís%2C%20BR`. O servidor Node.js com Express valida a entrada, consulta a OpenWeatherMap com unidades métricas e descrição em português, verifica a resposta e devolve os dados.

A consulta externa tem limite de 10 segundos, incluindo a leitura da resposta; no navegador, o limite é de 12 segundos. Funções de consulta, validação, formatação e apresentação têm responsabilidades separadas nos arquivos existentes. `server.js` exporta `createApp({ fetchImpl, apiKey, timeoutMs })` para permitir verificações com um provedor simulado.

Os erros do endpoint seguem o formato:

```json
{
  "error": "Cidade não encontrada. Verifique o nome e tente novamente.",
  "code": "CITY_NOT_FOUND"
}
```

| Status | Códigos |
| --- | --- |
| `400` | `CITY_REQUIRED`, `CITY_INVALID` — cidade ausente, formato inválido ou mais de 120 caracteres. |
| `404` | `CITY_NOT_FOUND` — cidade não encontrada. |
| `429` | `RATE_LIMITED` — limite de consultas atingido. |
| `502` | `INVALID_WEATHER_DATA` — resposta meteorológica inválida ou incompleta. |
| `503` | `SERVICE_UNAVAILABLE` — configuração ou serviço indisponível. |
| `504` | `UPSTREAM_TIMEOUT` — consulta externa excedeu o limite de tempo. |

## Estrutura

```text
weather app/
├── public/
│   ├── index.html
│   ├── script.js
│   └── style.css
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── README.md
└── server.js
```

O `.env` e o `node_modules/` existem apenas no ambiente local e estão ignorados pelo Git. O `package-lock.json` deve ser versionado para permitir instalações reproduzíveis com `npm ci`.

## Verificação

```sh
node --check server.js
node --check public/script.js
npm audit --omit=dev
```

No navegador, confira: busca válida, campo vazio, cidade inexistente, falha de conexão, imagem indisponível, navegação com Tab/Enter e telas estreitas. Erros de cidade devem aparecer junto ao campo; falhas de serviço usam o banner. Uma consulta malsucedida mantém o resultado anterior identificado.

## Publicar no Git

Confira a raiz antes de adicionar arquivos:

```sh
git rev-parse --show-toplevel
```

Se ela apontar para uma pasta acima deste projeto, inicialize um repositório próprio **dentro da pasta do Weather App**. Para um repositório novo:

```sh
git init -b main
git add .gitignore .env.example README.md package.json package-lock.json server.js public/
git status --short
git diff --cached --stat
git commit -m "feat: adiciona Weather App"
```

Depois, configure o `origin` com a URL do seu repositório e envie a branch `main`. Confira os arquivos preparados antes do commit: `.env`, dependências e logs devem ficar de fora.

## Hospedagem

A aplicação precisa de um ambiente que execute Node.js, pois o frontend depende de `/api/weather`. Configure `OPENWEATHER_API_KEY` nas variáveis de ambiente da hospedagem e inicie com `npm start`.

## Licença

Este projeto é de uso livre para fins de estudo e desenvolvimento.
