# Correção dos efeitos do avatar no Habbo

A versão `0.8.1-habboretro-fix3` corrige as cores e a transparência de Ghost,
Frozen e X-Ray sem modificar os CCTs do cliente Habbo.

- Os shaders `Lightest` e `Darkest` recebem `bgColor` e a tolerância para descartar o fundo.
- `foreColor` e `backColor` aceitam RGB e continuam aceitando índices de paleta.
- A máscara dos bitmaps de 32 bits usados por `Matte` vem da borda da imagem,
  antes de aplicar a coloração. Áreas brancas fechadas dentro da figura são preservadas.
- `Not Copy` com cores explícitas aplica a rampa de cores na textura, sem uma
  segunda inversão pelo shader. Frozen fica azul-claro; X-Ray usa sua rampa verde.

## Verificação

Com o polyfill compilado instalado em um hotel local e uma conta descartável:

```bash
QA_USERNAME=conta_descartavel QA_PASSWORD=senha \
node scripts/check-habbo-avatar-effects.mjs
```

As dependências Playwright e pngjs já fazem parte do projeto. `WEB_URL` pode
substituir `https://localhost`; `BROWSER_EXECUTABLE` pode indicar o Chromium;
`SHOT_DIR` permite salvar capturas. O teste não compra efeitos nem altera o banco.

O teste compara pixels dos modos 37/39 e dos efeitos 11/12, incluindo cenário,
corpo colorido e um detalhe branco fechado. Também repete atribuições RGB e
índices de paleta para exercitar o caminho que evita atualizações redundantes.
Foi conferido adicionalmente um avatar real em um quarto privado: entrada,
movimento e alternância sem efeito → X-Ray → Frozen → Ghost → sem efeito,
sem retângulos de fundo nem alertas de script.

As rampas usam os valores dos CCTs. Não foi medida fidelidade pixel a pixel
contra o Director original. A verificação de renderização cobre o backend WebGL2.
