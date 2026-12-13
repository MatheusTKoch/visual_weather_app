# Weather App

Aplicação web de previsão do tempo. O front usa Vue 3, Vite, TypeScript e Three.js (TresJS). A previsão é consultada na Open-Meteo direto do navegador, sem chave de API.

Repositório: https://github.com/MatheusTKoch/weather_app

## Como rodar

É preciso ter Node.js e npm.

```bash
git clone https://github.com/MatheusTKoch/weather_app.git
cd weather_app
npm install
npm run dev
```

## Testes e publicação

```bash
npm test
npm run typecheck
npm run build
npm run preview
```

`npm test` executa a suíte com Vitest. `npm run typecheck` verifica os tipos. `npm run build` gera o site estático na pasta `docs/`, publicada no GitHub Pages com base `/visual_weather_app/`. `npm run preview` serve esse build na máquina local.

## Dados e visual

A Open-Meteo tem licença de uso não comercial, e a atribuição dos dados segue a CC BY 4.0.